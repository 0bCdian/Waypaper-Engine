package wallpaper

import (
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/backend"
	imgpkg "waypaper-engine/daemon/internal/image"
	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/testutil"
)

func snapshotBackend(caps backend.Capabilities) *testutil.MockBackend {
	return &testutil.MockBackend{CapabilitiesFn: func() backend.Capabilities { return caps }}
}

func newMockImageStore(imgs ...*store.Image) *testutil.MockImageStore {
	return &testutil.MockImageStore{GetByIDFn: func(_ context.Context, id int) (*store.Image, error) {
		for _, img := range imgs {
			if img.ID == id {
				return img, nil
			}
		}
		return nil, store.ErrNotFound
	}}
}

func writeTempPNG(t *testing.T, dir string, name string) string {
	t.Helper()
	path := filepath.Join(dir, name)
	f, err := os.Create(path)
	require.NoError(t, err)
	img := image.NewNRGBA(image.Rect(0, 0, 100, 100))
	img.Set(0, 0, color.RGBA{255, 0, 0, 255})
	require.NoError(t, png.Encode(f, img))
	require.NoError(t, f.Close())
	return path
}

func makeConnected(mons ...monitor.Monitor) map[string]monitor.Monitor {
	m := make(map[string]monitor.Monitor, len(mons))
	for _, mon := range mons {
		m[mon.Name] = mon
	}
	return m
}

func staticOnlyCaps() backend.Capabilities {
	return backend.Capabilities{ContentKinds: []backend.ContentKind{backend.KindStaticImage}}
}

func allKindsCaps() backend.Capabilities {
	return backend.Capabilities{ContentKinds: []backend.ContentKind{
		backend.KindStaticImage,
		backend.KindGIF,
		backend.KindVideo,
		backend.KindWebWallpaper,
	}}
}

type snapshotInput struct {
	mode      monitor.MonitorMode
	stored    []string
	connected []string
	caps      backend.Capabilities
	audio     bool
	splitter  *imgpkg.Splitter
}

func snapshotOf(t *testing.T, img *store.Image, in snapshotInput) ([]backend.Output, []SkipReason) {
	t.Helper()
	var states []store.MonitorState
	for _, name := range in.stored {
		states = append(states, store.MonitorState{MonitorName: name, ImageID: 1, Mode: string(in.mode)})
	}
	connected := map[string]monitor.Monitor{}
	for i, name := range in.connected {
		connected[name] = monitor.Monitor{Name: name, X: i * 1920, Width: 1920, Height: 1080, Scale: 1}
	}
	images := newMockImageStore()
	if img != nil {
		img.ID = 1
		images = newMockImageStore(img)
	}
	snap, skips, err := BuildSnapshot(context.Background(), states, connected, images, in.splitter, snapshotBackend(in.caps), in.audio)
	require.NoError(t, err)
	return snap.Outputs, skips
}

func TestBuildSnapshot_ExtendSplitsAnImage(t *testing.T) {
	dir := t.TempDir()
	img := &store.Image{Path: writeTempPNG(t, dir, "img.png"), MediaType: "image"}
	both := []string{"DP-1", "DP-2"}

	outputs, skips := snapshotOf(t, img, snapshotInput{
		mode: monitor.ModeExtend, stored: both, connected: both, caps: staticOnlyCaps(), splitter: imgpkg.NewSplitter(dir),
	})

	assert.Empty(t, skips)
	require.Len(t, outputs, 2)
	assert.NotEqual(t, img.Path, outputs[0].Content.Path())
	assert.NotEqual(t, img.Path, outputs[1].Content.Path())
	assert.NotEqual(t, outputs[0].Content.Path(), outputs[1].Content.Path())
}

func TestBuildSnapshot_ExtendClonesOtherMedia(t *testing.T) {
	both := []string{"DP-1", "DP-2"}

	outputs, skips := snapshotOf(t, &store.Image{Path: "/dev/null", MediaType: "gif"}, snapshotInput{
		mode: monitor.ModeExtend, stored: both, connected: both, caps: allKindsCaps(),
	})

	assert.Empty(t, skips)
	require.Len(t, outputs, 2)
	for _, output := range outputs {
		assert.Equal(t, backend.GIF{Path_: "/dev/null"}, output.Content)
	}
}

func TestBuildSnapshot_VideoFollowsTheAudioSetting(t *testing.T) {
	for _, audio := range []bool{true, false} {
		outputs, _ := snapshotOf(t, &store.Image{Path: "/dev/null", MediaType: "video"}, snapshotInput{
			mode: monitor.ModeClone, stored: []string{"DP-1"}, connected: []string{"DP-1"}, caps: allKindsCaps(), audio: audio,
		})

		require.Len(t, outputs, 1)
		assert.Equal(t, audio, outputs[0].Content.(backend.Video).AudioEnabled)
	}
}

func TestBuildSnapshot_WebWallpaperUsesManifestAndOverrides(t *testing.T) {
	manifest := filepath.Join(t.TempDir(), "waypaper.json")
	require.NoError(t, os.WriteFile(manifest, []byte(`{"parallax_direction": "vertical"}`), 0o644))
	img := &store.Image{
		Path:      manifest,
		MediaType: "web",
		WebMeta: &store.WebMeta{
			ManifestPath:    manifest,
			PackageRoot:     filepath.Dir(manifest),
			WallpaperConfig: json.RawMessage(`{"speed":{"default":1.0,"type":"number"}}`),
		},
		WallpaperConfigOverrides: json.RawMessage(`{"speed":2.5}`),
	}

	outputs, skips := snapshotOf(t, img, snapshotInput{
		mode: monitor.ModeClone, stored: []string{"DP-1"}, connected: []string{"DP-1"}, caps: allKindsCaps(),
	})

	assert.Empty(t, skips)
	require.Len(t, outputs, 1)
	web := outputs[0].Content.(backend.WebWallpaper)
	assert.Equal(t, manifest, web.ManifestPath)
	assert.Equal(t, "vertical", web.ParallaxDirection)
	assert.JSONEq(t, `{"speed":2.5}`, string(web.Config))
}

func TestBuildSnapshot_SkipsWhatItCannotShow(t *testing.T) {
	dir := t.TempDir()
	broken := filepath.Join(dir, "broken.png")
	require.NoError(t, os.WriteFile(broken, []byte("not a png"), 0o644))
	tests := []struct {
		name string
		img  *store.Image
		mode monitor.MonitorMode
		want SkipKind
	}{
		{"image not in the library", nil, monitor.ModeClone, SkipImageMissing},
		{"file deleted", &store.Image{Path: "/nonexistent.png", MediaType: "image"}, monitor.ModeClone, SkipImageMissing},
		{"backend cannot play it", &store.Image{Path: "/dev/null", MediaType: "video"}, monitor.ModeClone, SkipKindUnsupported},
		{"image cannot be split", &store.Image{Path: broken, MediaType: "image"}, monitor.ModeExtend, SkipSplitFailed},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			both := []string{"DP-1", "DP-2"}

			outputs, skips := snapshotOf(t, tt.img, snapshotInput{
				mode: tt.mode, stored: both, connected: both, caps: staticOnlyCaps(), splitter: imgpkg.NewSplitter(dir),
			})

			assert.Empty(t, outputs)
			require.NotEmpty(t, skips)
			for _, skip := range skips {
				assert.Equal(t, tt.want, skip.Kind)
			}
		})
	}
}

func TestBuildSnapshot_SkipsDisconnectedMonitors(t *testing.T) {
	outputs, skips := snapshotOf(t, &store.Image{Path: "/dev/null", MediaType: "image"}, snapshotInput{
		mode: monitor.ModeClone, stored: []string{"DP-1", "DP-2"}, connected: []string{"DP-1"}, caps: staticOnlyCaps(),
	})

	require.Len(t, outputs, 1)
	assert.Equal(t, "DP-1", outputs[0].Monitor.Name)
	require.Len(t, skips, 1)
	assert.Equal(t, SkipMonitorDisconnected, skips[0].Kind)
	assert.Equal(t, "DP-2", skips[0].MonitorName)
}

func TestBuildSnapshot_ReturnsStoreErrors(t *testing.T) {
	storeDown := errors.New("db connection lost")
	images := &testutil.MockImageStore{GetByIDFn: func(context.Context, int) (*store.Image, error) { return nil, storeDown }}

	_, _, err := BuildSnapshot(context.Background(), []store.MonitorState{{MonitorName: "DP-1", ImageID: 1, Mode: "clone"}},
		map[string]monitor.Monitor{"DP-1": {Name: "DP-1"}}, images, nil, snapshotBackend(staticOnlyCaps()), false)

	require.ErrorIs(t, err, storeDown)
}

// Rows written before monitor names were unique can still hold two images for one monitor.
func TestBuildSnapshot_NewestRowPerMonitorWins(t *testing.T) {
	images := newMockImageStore(&store.Image{ID: 1, Path: "/dev/null", MediaType: "image"}, &store.Image{ID: 2, Path: "/dev/zero", MediaType: "image"})
	now := time.Now()

	snap, _, err := BuildSnapshot(context.Background(), []store.MonitorState{
		{MonitorName: "DP-1", ImageID: 1, Mode: "individual", SetAt: now.Add(-time.Hour)},
		{MonitorName: "DP-1", ImageID: 2, Mode: "individual", SetAt: now},
	}, map[string]monitor.Monitor{"DP-1": {Name: "DP-1"}}, images, nil, snapshotBackend(staticOnlyCaps()), false)

	require.NoError(t, err)
	require.Len(t, snap.Outputs, 1)
	assert.Equal(t, "/dev/zero", snap.Outputs[0].Content.Path())
}

func TestBuildSnapshot_WebWallpaperWithUnreadableConfigLoadsWithoutIt(t *testing.T) {
	path := filepath.Join(t.TempDir(), "waypaper.json")
	require.NoError(t, os.WriteFile(path, []byte(`{}`), 0o644))
	img := &store.Image{
		ID:                       5,
		Path:                     path,
		MediaType:                "web",
		WebMeta:                  &store.WebMeta{ManifestPath: path, WallpaperConfig: json.RawMessage(`{"speed":{"default":1}}`)},
		WallpaperConfigOverrides: json.RawMessage(`not json`),
	}

	snap, skips, err := BuildSnapshot(
		context.Background(),
		[]store.MonitorState{{MonitorName: "DP-1", ImageID: 5, Mode: "clone"}},
		makeConnected(monitor.Monitor{Name: "DP-1"}),
		newMockImageStore(img), nil,
		snapshotBackend(allKindsCaps()),
		false,
	)

	require.NoError(t, err)
	assert.Empty(t, skips)
	require.Len(t, snap.Outputs, 1)
	assert.JSONEq(t, `{}`, string(snap.Outputs[0].Content.(backend.WebWallpaper).Config))
}

func TestBuildSnapshot_RestoresFilesOutsideTheGallery(t *testing.T) {
	dir := t.TempDir()
	first, second := writeTempPNG(t, dir, "first.png"), writeTempPNG(t, dir, "second.png")

	snap, skips, err := BuildSnapshot(context.Background(), []store.MonitorState{
		{MonitorName: "DP-1", ImagePath: first, Mode: "individual"},
		{MonitorName: "DP-2", ImagePath: second, Mode: "individual"},
		{MonitorName: "DP-3", ImagePath: filepath.Join(dir, "deleted.png"), Mode: "individual"},
	}, makeConnected(monitor.Monitor{Name: "DP-1"}, monitor.Monitor{Name: "DP-2"}, monitor.Monitor{Name: "DP-3"}),
		newMockImageStore(), nil, snapshotBackend(staticOnlyCaps()), false)

	require.NoError(t, err)
	require.Len(t, snap.Outputs, 2)
	assert.Equal(t, first, snap.Outputs[0].Content.Path())
	assert.Equal(t, second, snap.Outputs[1].Content.Path())
	require.Len(t, skips, 1)
	assert.Equal(t, SkipImageMissing, skips[0].Kind)
}

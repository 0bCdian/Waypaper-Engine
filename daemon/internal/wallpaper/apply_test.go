package wallpaper

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/events"
	imgpkg "waypaper-engine/daemon/internal/image"
	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/testutil"
)

type applyFixture struct {
	opts    ApplyOpts
	applied backend.Snapshot
	history []store.ImageHistoryEntry
	states  []store.MonitorState
	events  []events.Event
}

func newApplyFixture(img *store.Image, mode monitor.MonitorMode, monitorNames ...string) *applyFixture {
	f := &applyFixture{}
	f.opts = ApplyOpts{
		Image:  img,
		Mode:   mode,
		Source: store.HistorySource{Type: "manual"},
		Backend: &testutil.MockBackend{
			NameFn:         func() string { return "test" },
			CapabilitiesFn: allKindsCaps,
			ApplyFn: func(_ context.Context, snap backend.Snapshot) error {
				f.applied = snap
				return nil
			},
		},
		History: &testutil.MockHistoryStore{AppendFn: func(_ context.Context, e store.ImageHistoryEntry) (*store.ImageHistoryEntry, error) {
			f.history = append(f.history, e)
			return &e, nil
		}},
		MonState: &testutil.MockMonitorStateStore{SetFn: func(_ context.Context, state store.MonitorState) error {
			f.states = append(f.states, state)
			return nil
		}},
		Bus: &testutil.MockBus{PublishFn: func(e events.Event) { f.events = append(f.events, e) }},
	}
	for i, name := range monitorNames {
		f.opts.Monitors = append(f.opts.Monitors, monitor.Monitor{Name: name, X: i * 200, Width: 200, Height: 100, Scale: 1})
	}
	return f
}

func TestApply_RecordsAndPublishesWhatItShows(t *testing.T) {
	img := &store.Image{ID: 1, Name: "test.jpg", Path: "/tmp/test.jpg", Tags: []string{"nature"}, Colors: []string{"#aabbcc"}}
	f := newApplyFixture(img, monitor.ModeClone, "DP-1", "DP-2")

	require.NoError(t, Apply(context.Background(), f.opts))

	require.Len(t, f.applied.Outputs, 2)
	require.Len(t, f.states, 2)
	for i, name := range []string{"DP-1", "DP-2"} {
		assert.Equal(t, name, f.applied.Outputs[i].Monitor.Name)
		assert.Equal(t, img.Path, f.applied.Outputs[i].Content.Path())
		assert.Equal(t, name, f.states[i].MonitorName)
		assert.Equal(t, 1, f.states[i].ImageID)
		assert.Equal(t, "test", f.states[i].Backend)
	}
	require.Len(t, f.history, 1)
	assert.Equal(t, 1, f.history[0].ImageID)
	assert.Equal(t, "test.jpg", f.history[0].ImageName)
	assert.Equal(t, []string{"DP-1", "DP-2"}, f.history[0].Monitors)
	assert.Equal(t, "clone", f.history[0].Mode)
	assert.Equal(t, "test", f.history[0].Backend)
	require.Len(t, f.events, 1)
	assert.Equal(t, events.WallpaperChanged, f.events[0].Type)
	for key, want := range map[string]any{
		"image_id": 1, "media_type": "image", "path": img.Path, "backend": "test", "tags": img.Tags, "colors": img.Colors,
	} {
		assert.Equal(t, want, f.events[0].Data[key], key)
	}
}

func TestApply_ExtendSplitsAnImage(t *testing.T) {
	dir := t.TempDir()
	img := &store.Image{ID: 99, Path: writeTempPNG(t, dir, "src.png"), MediaType: "image"}
	f := newApplyFixture(img, monitor.ModeExtend, "DP-1", "DP-2")
	f.opts.Splitter = imgpkg.NewSplitter(dir)

	require.NoError(t, Apply(context.Background(), f.opts))

	require.Len(t, f.applied.Outputs, 2)
	left, right := f.applied.Outputs[0].Content.Path(), f.applied.Outputs[1].Content.Path()
	assert.NotEqual(t, img.Path, left)
	assert.NotEqual(t, img.Path, right)
	assert.NotEqual(t, left, right)
}

func TestApply_ExtendClonesMediaItCannotSplit(t *testing.T) {
	for _, mediaType := range []string{"gif", "video", "web"} {
		t.Run(mediaType, func(t *testing.T) {
			img := &store.Image{ID: 1, Path: "/tmp/media", MediaType: mediaType, WebMeta: &store.WebMeta{ManifestPath: "/w.json", PackageRoot: "/w"}}
			f := newApplyFixture(img, monitor.ModeExtend, "DP-1", "DP-2")

			require.NoError(t, Apply(context.Background(), f.opts))

			require.Len(t, f.applied.Outputs, 2)
			assert.Equal(t, f.applied.Outputs[0].Content, f.applied.Outputs[1].Content)
			assert.Equal(t, "extend", f.history[0].Mode)
			require.Len(t, f.states, 2)
			assert.Equal(t, "extend", f.states[0].Mode)
		})
	}
}

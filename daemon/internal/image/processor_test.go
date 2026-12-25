package image

import (
	"context"
	"image"
	"image/png"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/events"
	"waypaper-engine/daemon/internal/testutil"
)

func TestProcessBatch_EndsWhenImagesDirCannotBeCreated(t *testing.T) {
	file := filepath.Join(t.TempDir(), "file")
	require.NoError(t, os.WriteFile(file, nil, 0o600))

	bus := events.NewBus()
	completed := bus.Subscribe(events.ProcessingComplete)
	p := NewProcessor(nil, bus, filepath.Join(file, "images"), t.TempDir())

	batchID := p.ProcessBatchWithFolder(context.Background(), []string{"a.png", "b.png"}, nil)

	select {
	case evt := <-completed:
		assert.Equal(t, batchID, evt.Data["batch_id"])
		assert.Equal(t, 0, evt.Data["succeeded"])
		assert.Equal(t, 2, evt.Data["failed"])
	case <-time.After(5 * time.Second):
		t.Fatal("the batch never ended")
	}
}

func TestProcessBatch_TranscodesAPreviewForTheVideoThatNeedsOne(t *testing.T) {
	ffmpeg, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("ffmpeg not installed")
	}
	dir := t.TempDir()
	broken := filepath.Join(dir, "broken.png")
	require.NoError(t, os.WriteFile(broken, []byte("not an image"), 0o600))
	generate := func(name, codec string) string {
		path := filepath.Join(dir, name)
		out, err := exec.Command(ffmpeg, "-loglevel", "error", "-f", "lavfi",
			"-i", "testsrc=duration=0.4:size=64x64", "-c:v", codec, "-pix_fmt", "yuv420p", path).CombinedOutput()
		require.NoError(t, err, string(out))
		return path
	}
	paths := []string{broken, generate("old.mp4", "mpeg4"), generate("modern.mp4", "libx264")}
	p := NewProcessor(testutil.OpenTestDB(t).ImageStore(), events.NewBus(), filepath.Join(dir, "images"), t.TempDir())

	created, err := p.processBatchSync(context.Background(), paths, "batch", nil)

	require.NoError(t, err)
	require.Len(t, created, 2)
	assert.NotEmpty(t, created[0].PreviewPath)
	assert.Empty(t, created[1].PreviewPath)
	assert.NotEmpty(t, created[0].Thumbnails)
	assert.NotEmpty(t, created[1].Thumbnails)
}

func TestProcessBatch_KeepsBothFilesWithTheSameName(t *testing.T) {
	dir := t.TempDir()
	writeImage := func(folder string, width int) string {
		path := filepath.Join(dir, folder, "wall.png")
		require.NoError(t, os.MkdirAll(filepath.Dir(path), 0o755))
		file, err := os.Create(path)
		require.NoError(t, err)
		require.NoError(t, png.Encode(file, image.NewGray(image.Rect(0, 0, width, 10))))
		require.NoError(t, file.Close())
		return path
	}
	paths := []string{writeImage("one", 10), writeImage("two", 20)}
	p := NewProcessor(testutil.OpenTestDB(t).ImageStore(), events.NewBus(), filepath.Join(dir, "images"), t.TempDir())

	created, err := p.processBatchSync(context.Background(), paths, "batch", nil)

	require.NoError(t, err)
	require.Len(t, created, 2)
	assert.NotEqual(t, created[0].Path, created[1].Path)
	for i, img := range created {
		original, err := os.ReadFile(paths[i])
		require.NoError(t, err)
		imported, err := os.ReadFile(img.Path)
		require.NoError(t, err)
		assert.Equal(t, original, imported)
	}
}

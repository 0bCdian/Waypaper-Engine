package image

import (
	"context"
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

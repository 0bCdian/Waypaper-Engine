package image

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/events"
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

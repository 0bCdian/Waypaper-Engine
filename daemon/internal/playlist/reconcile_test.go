package playlist

import (
	"context"
	"testing"
	"testing/synctest"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/monitor"
)

func TestReconcileAfterPlaylistUpdate(t *testing.T) {
	tests := []struct {
		name          string
		showing       int
		newOrder      []int
		wantRow, next int
	}{
		{"images added after the current one", 2, []int{1, 2, 4, 5, 3}, 1, 4},
		{"current image moved", 3, []int{3, 1, 2}, 0, 1},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				ctx := context.Background()
				mgr, playlists, applied := newTestManager(t, []string{"DP-1"}, timerPlaylist(1, 1, 2, 3))
				defer mgr.StopAll()
				require.NoError(t, mgr.Start(ctx, 1, monitor.Target{Monitors: []string{"DP-1"}}))
				require.NoError(t, mgr.JumpTo(ctx, 1, tt.showing))
				applied.reset()

				playlists.mu.Lock()
				playlists.playlists[1].Images = playlistImages(tt.newOrder...)
				playlists.mu.Unlock()
				require.NoError(t, mgr.ReconcileAfterPlaylistUpdate(ctx, 1))

				run := mgr.active.get(1)
				assert.Equal(t, tt.wantRow, run.CurrentIndex)
				assert.Equal(t, tt.showing, run.CurrentImageID)
				wait(time.Hour)
				assert.Equal(t, []string{imagePath(tt.showing), imagePath(tt.next)}, applied.paths())
			})
		})
	}
}

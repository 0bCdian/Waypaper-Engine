package playlist

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/store"
)

// TestRestorePersistedRuns_DoesNotReapplyWallpaper verifies that
// RestorePersistedRuns does NOT call SetWallpaper on the backend.
// wallpaper.Restore (a separate code path) is responsible for the initial
// wallpaper application on daemon restart; calling SetWallpaper a second time
// from startPlaylist races the first call and can cause one monitor to stay
// blank (see: wal-qt retry-loop collision).
func TestRestorePersistedRuns_DoesNotReapplyWallpaper(t *testing.T) {
	ctx := context.Background()

	// Two playlists, one monitor each, both were running.
	pl1 := &store.Playlist{
		ID:   1,
		Name: "playlist-1",
		Images: []store.PlaylistImage{
			{ImageID: 10, MediaType: "image"},
		},
		Configuration: store.PlaylistConfiguration{
			Type:     "timer",
			Interval: 60,
			Order:    "sequential",
		},
		Playback: &store.PlaylistPlayback{
			WasRunning:   true,
			CurrentIndex: 0,
			Monitors:     []string{"DP-1"},
		},
	}
	pl2 := &store.Playlist{
		ID:   2,
		Name: "playlist-2",
		Images: []store.PlaylistImage{
			{ImageID: 20, MediaType: "image"},
		},
		Configuration: store.PlaylistConfiguration{
			Type:     "timer",
			Interval: 60,
			Order:    "sequential",
		},
		Playback: &store.PlaylistPlayback{
			WasRunning:   true,
			CurrentIndex: 0,
			Monitors:     []string{"DP-2"},
		},
	}

	mgr, playlistStore, rec := newTestManager(t, []string{"DP-1", "DP-2"}, pl1, pl2)

	err := mgr.RestorePersistedRuns(ctx)
	require.NoError(t, err)

	// --- Assert 1: zero Apply calls ---
	rec.mu.Lock()
	callCount := len(rec.calls)
	rec.mu.Unlock()
	assert.Equal(t, 0, callCount,
		"RestorePersistedRuns must not call Apply on the backend; wallpaper.Restore owns that path")

	// --- Assert 2: both playlists are active in the state store ---
	inst1 := mgr.active.get(1)
	require.NotNil(t, inst1, "playlist 1 should be active after restore")
	assert.Equal(t, []string{"DP-1"}, inst1.Monitors)

	inst2 := mgr.active.get(2)
	require.NotNil(t, inst2, "playlist 2 should be active after restore")
	assert.Equal(t, []string{"DP-2"}, inst2.Monitors)

	// --- Assert 3: playback was re-persisted with was_running=true ---
	playlistStore.mu.RLock()
	pb1 := playlistStore.playbacks[1]
	pb2 := playlistStore.playbacks[2]
	playlistStore.mu.RUnlock()

	require.NotNil(t, pb1, "playback for playlist 1 should be saved")
	assert.True(t, pb1.WasRunning, "playlist 1 playback.was_running must be true")

	require.NotNil(t, pb2, "playback for playlist 2 should be saved")
	assert.True(t, pb2.WasRunning, "playlist 2 playback.was_running must be true")
}

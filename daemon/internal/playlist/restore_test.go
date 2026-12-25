package playlist

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/store"
)

func TestRestorePersistedRuns_DoesNotReapplyWallpaper(t *testing.T) {
	first, second := timerPlaylist(1, 10), timerPlaylist(2, 20)
	first.Playback = &store.PlaylistPlayback{WasRunning: true, Monitors: []string{"DP-1"}}
	second.Playback = &store.PlaylistPlayback{WasRunning: true, Monitors: []string{"DP-2"}}
	mgr, playlists, applied := newTestManager(t, []string{"DP-1", "DP-2"}, first, second)
	defer mgr.StopAll()

	require.NoError(t, mgr.RestorePersistedRuns(context.Background()))

	assert.Empty(t, applied.paths(), "wallpaper.Restore already shows the images")
	for id, monitorName := range map[int]string{1: "DP-1", 2: "DP-2"} {
		run := mgr.active.get(id)
		require.NotNil(t, run)
		assert.Equal(t, []string{monitorName}, run.Monitors)
		assert.True(t, playlists.playbacks[id].WasRunning)
	}
}

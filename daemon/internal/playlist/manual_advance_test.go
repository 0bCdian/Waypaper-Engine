package playlist

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
)

func intPtr(v int) *int { return &v }

func TestJumpTo(t *testing.T) {
	ctx := context.Background()
	pl := &store.Playlist{
		ID:            10,
		Name:          "timer",
		Configuration: store.PlaylistConfiguration{Type: "timer", Interval: 300, Order: "ordered"},
	}
	for id := 1; id <= 4; id++ {
		pl.Images = append(pl.Images, store.PlaylistImage{ImageID: id, MediaType: "image"})
	}
	mgr, _, _ := newTestManager(t, []string{"DP-1"}, pl)
	require.Error(t, mgr.JumpTo(ctx, pl.ID, 3), "not running")
	require.NoError(t, mgr.Start(ctx, pl.ID, monitor.Target{Monitors: []string{"DP-1"}}))
	defer mgr.StopAll()

	require.NoError(t, mgr.JumpTo(ctx, pl.ID, 3))
	assert.Equal(t, 3, mgr.active.get(pl.ID).CurrentImageID)
	require.NoError(t, mgr.Next(ctx, pl.ID))
	assert.Equal(t, 4, mgr.active.get(pl.ID).CurrentImageID)

	require.Error(t, mgr.JumpTo(ctx, pl.ID, 99))
	assert.Equal(t, 4, mgr.active.get(pl.ID).CurrentImageID)
}

func TestPauseAllAndResumeAll_SkipPlaylistsAlreadyThere(t *testing.T) {
	ctx := context.Background()
	mgr, playlistStore := newTargetTestManager(t, "DP-1", "DP-2")
	second := *playlistStore.playlists[1]
	second.ID = 2
	playlistStore.playlists[2] = &second
	require.NoError(t, mgr.Start(ctx, 1, monitor.Target{Monitors: []string{"DP-1"}}))
	require.NoError(t, mgr.Start(ctx, 2, monitor.Target{Monitors: []string{"DP-2"}}))
	defer mgr.StopAll()

	require.NoError(t, mgr.Pause(ctx, 1))
	assert.Equal(t, 1, mgr.PauseAll(ctx))
	for id := range 2 {
		inst := mgr.active.get(id + 1)
		assert.True(t, inst.Paused)
		assert.Nil(t, inst.NextChangeAt)
		assert.True(t, playlistStore.playbacks[id+1].Paused)
	}

	assert.Equal(t, 2, mgr.ResumeAll(ctx))
	assert.Equal(t, 0, mgr.ResumeAll(ctx))
	assert.NotNil(t, mgr.active.get(1).NextChangeAt)
}

func TestManualAdvance_SkipsClockPlaylists(t *testing.T) {
	for _, clockType := range []string{"time_of_day", "day_of_week"} {
		t.Run(clockType, func(t *testing.T) {
			ctx := context.Background()
			clock, timer := timerPlaylist(1, 1, 2), timerPlaylist(2, 3, 4)
			clock.Configuration.Type = clockType
			clock.Images[0].Time = intPtr(100)
			mgr, _, _ := newTestManager(t, []string{"DP-1", "DP-2"}, clock, timer)
			defer mgr.StopAll()

			advanced, err := mgr.NextAll(ctx)
			require.NoError(t, err)
			assert.Equal(t, 0, advanced)

			require.NoError(t, mgr.Start(ctx, 1, monitor.Target{Monitors: []string{"DP-1"}}))
			require.ErrorIs(t, mgr.Next(ctx, 1), ErrManualAdvanceNotAllowed)
			require.ErrorIs(t, mgr.Previous(ctx, 1), ErrManualAdvanceNotAllowed)
			_, err = mgr.NextAll(ctx)
			require.ErrorIs(t, err, ErrManualAdvanceNotAllowed)

			require.NoError(t, mgr.Start(ctx, 2, monitor.Target{Monitors: []string{"DP-2"}}))
			advanced, err = mgr.NextAll(ctx)
			require.NoError(t, err)
			assert.Equal(t, 1, advanced)
		})
	}
}

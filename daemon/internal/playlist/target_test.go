package playlist

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/events"
	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/testutil"
)

func newTargetTestManager(t *testing.T, connected ...string) (*Manager, *inMemPlaylistStore) {
	t.Helper()

	pl := &store.Playlist{
		ID:   1,
		Name: "declared",
		Images: []store.PlaylistImage{
			{ImageID: 10, MediaType: "image"},
		},
		Configuration: store.PlaylistConfiguration{
			Type:     "timer",
			Interval: 3600,
			Order:    "ordered",
		},
	}

	mgr, playlistStore, _ := newTestManager(t, connected, pl)
	return mgr, playlistStore
}

func TestStart_keepsDeclaredMonitorsAndRecordsAppliedSubset(t *testing.T) {
	ctx := context.Background()
	mgr, _ := newTargetTestManager(t, "DP-1")

	require.NoError(t, mgr.Start(ctx, 1, monitor.Target{Monitors: []string{"DP-1", "DP-2"}}))

	inst := mgr.active.get(1)
	require.NotNil(t, inst)
	assert.Equal(t, []string{"DP-1", "DP-2"}, inst.Monitors)
	assert.Equal(t, []string{"DP-1"}, inst.AppliedTo)
}

func TestStart_noDeclaredMonitorConnectedFails(t *testing.T) {
	ctx := context.Background()
	mgr, _ := newTargetTestManager(t, "DP-1")

	require.Error(t, mgr.Start(ctx, 1, monitor.Target{Monitors: []string{"DP-9"}}))
}

func TestStart_onOtherMonitorsStopsTheOldRun(t *testing.T) {
	ctx := context.Background()
	mgr, _ := newTargetTestManager(t, "DP-1", "DP-2")
	require.NoError(t, mgr.Start(ctx, 1, monitor.Target{Monitors: []string{"DP-1"}}))
	oldRun := mgr.runs[1]

	require.NoError(t, mgr.Start(ctx, 1, monitor.Target{Monitors: []string{"DP-2"}}))

	require.Error(t, oldRun.playCtx.Err())
	assert.Nil(t, oldRun.sched.NextChangeAt())
	assert.Equal(t, []string{"DP-2"}, mgr.active.get(1).Monitors)
	assert.Equal(t, 1, mgr.StopAll())
}

func TestStartStopStart_declaredSetIsIdenticalEveryTime(t *testing.T) {
	ctx := context.Background()
	mgr, _ := newTargetTestManager(t, "DP-1")

	declared := []string{"DP-1", "DP-2"}

	require.NoError(t, mgr.Start(ctx, 1, monitor.Target{Monitors: declared}))
	first := mgr.active.get(1).Monitors

	require.NoError(t, mgr.Stop(ctx, 1))

	require.NoError(t, mgr.Start(ctx, 1, monitor.Target{Monitors: declared}))
	second := mgr.active.get(1).Monitors

	assert.Equal(t, declared, first)
	assert.Equal(t, declared, second)
}

func TestPlaybackRoundTrip_restoresFullDeclaredSet(t *testing.T) {
	ctx := context.Background()
	mgr, playlistStore := newTargetTestManager(t, "DP-1")

	require.NoError(t, mgr.Start(ctx, 1, monitor.Target{Monitors: []string{"DP-1", "DP-2"}, Extend: true}))
	mgr.Shutdown(ctx)

	playlistStore.mu.RLock()
	pb := playlistStore.playbacks[1]
	playlistStore.mu.RUnlock()
	require.NotNil(t, pb)
	assert.Equal(t, []string{"DP-1", "DP-2"}, pb.Monitors)
	assert.True(t, pb.Extend)

	require.NoError(t, mgr.RestorePersistedRuns(ctx))

	inst := mgr.active.get(1)
	require.NotNil(t, inst)
	assert.Equal(t, []string{"DP-1", "DP-2"}, inst.Monitors)
	assert.Equal(t, []string{"DP-1"}, inst.AppliedTo)
	assert.True(t, inst.Extend)
}

func TestOnTick_followsMonitorsConnectedAfterStart(t *testing.T) {
	ctx := context.Background()
	mgr, _ := newTargetTestManager(t, "DP-1")
	target := monitor.Target{Monitors: []string{"DP-1", "DP-2"}}
	require.NoError(t, mgr.Start(ctx, 1, target))

	mgr.monitorManager = monitorsConnected("DP-1", "DP-2")
	require.Equal(t, 0, mgr.onTick(ctx, 1, 0, target))
	assert.Equal(t, []string{"DP-1", "DP-2"}, mgr.active.get(1).AppliedTo)

	mgr.monitorManager = monitorsConnected("DP-2")
	require.NoError(t, mgr.Next(ctx, 1))
	assert.Equal(t, []string{"DP-2"}, mgr.active.get(1).AppliedTo)

	mgr.monitorManager = monitorsConnected()
	assert.Equal(t, -1, mgr.onTick(ctx, 1, 0, target))
}

func TestMonitorsConnected_resumesAndShowsRunWaitingForItsMonitor(t *testing.T) {
	ctx := context.Background()
	mgr, playlistStore := newTargetTestManager(t, "eDP-1")
	midnight := 0
	playlistStore.playlists[1].Configuration.Type = "time_of_day"
	playlistStore.playlists[1].Images[0].Time = &midnight
	playlistStore.playlists[1].Playback = &store.PlaylistPlayback{WasRunning: true, Monitors: []string{"DP-1"}}
	require.NoError(t, mgr.RestorePersistedRuns(ctx))
	require.Nil(t, mgr.active.get(1))

	mgr.monitorManager = monitorsConnected("eDP-1", "DP-1")
	mgr.MonitorsConnected(ctx, []string{"DP-1"})

	require.NotNil(t, mgr.active.get(1))
	assert.Len(t, mgr.registry.Active().(*recordingBackend).calls, 1)
}

func TestCancelledWaitingRunStaysStoppedWhenItsMonitorConnects(t *testing.T) {
	ctx := context.Background()
	mgr, playlistStore := newTargetTestManager(t, "eDP-1")
	playlistStore.playlists[1].Playback = &store.PlaylistPlayback{WasRunning: true, Monitors: []string{"DP-1"}}

	mgr.StopAll()

	mgr.monitorManager = monitorsConnected("DP-1")
	mgr.MonitorsConnected(ctx, []string{"DP-1"})
	assert.Nil(t, mgr.active.get(1))
}

func TestStart_replacesPlaylistWaitingForTheSameMonitor(t *testing.T) {
	ctx := context.Background()
	mgr, playlistStore := newTargetTestManager(t, "eDP-1")
	waiting := *playlistStore.playlists[1]
	waiting.ID = 2
	waiting.Playback = &store.PlaylistPlayback{WasRunning: true, Monitors: []string{"DP-1"}}
	playlistStore.playlists[2] = &waiting

	require.NoError(t, mgr.Start(ctx, 1, monitor.Target{Monitors: []string{"eDP-1", "DP-1"}}))

	assert.False(t, playlistStore.playlists[2].Playback.WasRunning)
	assert.True(t, playlistStore.playlists[1].Playback.WasRunning)
}

func TestMonitorsConnected_reappliesOnlyWhenPlaylistMovedOnWithoutIt(t *testing.T) {
	ctx := context.Background()
	mgr, _ := newTargetTestManager(t, "DP-1", "DP-2")
	applied := mgr.registry.Active().(*recordingBackend)
	target := monitor.Target{Monitors: []string{"DP-1", "DP-2"}}
	require.NoError(t, mgr.Start(ctx, 1, target))

	mgr.MonitorsConnected(ctx, []string{"DP-2"})
	require.Len(t, applied.calls, 1)

	mgr.monitorManager = monitorsConnected("DP-1")
	require.Equal(t, 0, mgr.onTick(ctx, 1, 0, target))
	mgr.monitorManager = monitorsConnected("DP-1", "DP-2")
	mgr.MonitorsConnected(ctx, []string{"DP-2"})

	require.Len(t, applied.calls, 3)
	assert.Len(t, applied.calls[2].Outputs, 2)
	assert.Equal(t, []string{"DP-1", "DP-2"}, mgr.active.get(1).AppliedTo)
}

func TestMonitorsConnected_leavesOtherPlaylistOnThatMonitorRunning(t *testing.T) {
	ctx := context.Background()
	mgr, playlistStore := newTargetTestManager(t, "DP-1")
	waiting := *playlistStore.playlists[1]
	waiting.ID = 2
	waiting.Playback = &store.PlaylistPlayback{WasRunning: true, Monitors: []string{"DP-1"}}
	require.NoError(t, mgr.Start(ctx, 1, monitor.Target{Monitors: []string{"DP-1"}}))
	playlistStore.playlists[2] = &waiting

	mgr.MonitorsConnected(ctx, []string{"DP-1"})

	assert.NotNil(t, mgr.active.get(1))
	assert.Nil(t, mgr.active.get(2))
}

func TestShutdown_doesNotAnnounceRunsAsStopped(t *testing.T) {
	ctx := context.Background()
	mgr, _ := newTargetTestManager(t, "DP-1")
	require.NoError(t, mgr.Start(ctx, 1, monitor.Target{Monitors: []string{"DP-1"}}))
	var published []events.EventType
	mgr.bus = &testutil.MockBus{PublishFn: func(e events.Event) { published = append(published, e.Type) }}

	require.Equal(t, 1, mgr.Shutdown(ctx))

	assert.NotContains(t, published, events.PlaylistStopped)
}

package playlist

import (
	"context"
	"slices"
	"testing"
	"testing/synctest"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/testutil"
)

func newShuffledManager(t *testing.T, order []int) (*Manager, *inMemPlaylistStore, *inMemStateStore) {
	t.Helper()
	images := map[int]*store.Image{}
	pl := &store.Playlist{
		ID:            1,
		Name:          "shuffled",
		Configuration: store.PlaylistConfiguration{Type: "timer", Interval: 3600, Order: "random"},
		Playback:      &store.PlaylistPlayback{TimerIndices: order, CurrentIndex: order[0]},
	}
	for id := range order {
		images[id] = &store.Image{ID: id, Path: "/x.jpg", MediaType: "image"}
		pl.Images = append(pl.Images, store.PlaylistImage{ImageID: id, MediaType: "image"})
	}
	playlistStore := newInMemPlaylistStore(pl)
	stateStore := newInMemStateStore()
	mgr := NewManager(
		playlistStore, stateStore, &noopHistoryStore{},
		&stubImageStore{images: images}, &noopMonitorStateStore{},
		testutil.NewRegistry(t, &recordingBackend{}),
		&staticMonitorManager{monitors: []monitor.Monitor{{Name: "DP-1"}}}, &noopBus{}, nil, &noopConfig{},
	)
	require.NoError(t, mgr.Start(context.Background(), 1, monitor.Target{Monitors: []string{"DP-1"}}))
	t.Cleanup(func() { mgr.StopAll() })
	return mgr, playlistStore, stateStore
}

func TestShuffle_NextAndPreviousFollowTheTimerOrder(t *testing.T) {
	ctx := context.Background()
	order := []int{2, 0, 3, 1}
	mgr, _, stateStore := newShuffledManager(t, order)
	current := func() int { return stateStore.GetActivePlaylistByID(1).CurrentIndex }

	require.Equal(t, order[0], current())
	for _, want := range []int{0, 3, 1, 2} {
		require.NoError(t, mgr.Next(ctx, 1))
		assert.Equal(t, want, current())
	}
	for _, want := range []int{1, 3, 0} {
		require.NoError(t, mgr.Previous(ctx, 1))
		assert.Equal(t, want, current())
	}
}

func TestShuffle_TickSavesThePositionItMovedTo(t *testing.T) {
	ctx := context.Background()
	order := []int{2, 0, 3, 1}
	mgr, playlistStore, _ := newShuffledManager(t, order)

	require.Equal(t, 0, mgr.onTick(ctx, 1, 0, monitor.Target{Monitors: []string{"DP-1"}}))

	pl, err := playlistStore.GetByID(ctx, 1)
	require.NoError(t, err)
	assert.Equal(t, order, pl.Playback.TimerIndices)
	assert.Equal(t, 0, pl.Playback.CurrentIndex)
}

func TestTimerScheduler_ShuffleStartsAtTheShownRow(t *testing.T) {
	sched := NewScheduler(SchedulerConfig{Type: "timer", Interval: 60, Order: "random", TotalImages: 20, StartIndex: 7})
	order, cursor, ok := TimerTraversalSnapshot(sched)
	require.True(t, ok)
	assert.Equal(t, slices.Index(order, 7), cursor)
}

func TestTimerScheduler_ContinuesFromTheAppliedRow(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var requested []int
		sched := NewScheduler(SchedulerConfig{Type: "timer", Interval: 60, Order: "ordered", TotalImages: 5})
		sched.Start(func(row int) int {
			requested = append(requested, row)
			if row == 1 {
				return 3
			}
			return row
		})
		defer sched.Stop()

		wait(2 * time.Minute)
		assert.Equal(t, []int{1, 4}, requested)
	})
}

func TestStart_TimerContinuesAfterSkippedItems(t *testing.T) {
	mgr, playlistStore, stateStore := newShuffledManager(t, []int{2, 0, 3, 1})
	playlistStore.playlists[1].Images[2].MediaType = "video"
	playlistStore.playlists[1].Playback = &store.PlaylistPlayback{TimerIndices: []int{2, 0, 3, 1}, CurrentIndex: 2}

	require.NoError(t, mgr.Start(context.Background(), 1, monitor.Target{Monitors: []string{"DP-1"}}))

	require.Equal(t, 0, stateStore.GetActivePlaylistByID(1).CurrentIndex)
	order, cursor, _ := TimerTraversalSnapshot(mgr.runs[1].sched)
	assert.Equal(t, 0, order[cursor])
}

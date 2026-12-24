package playlist

import (
	"context"
	"errors"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/testutil"
)

func intPtr(v int) *int { return &v }

func TestNext_RejectsTimeOfDayAndDayOfWeek(t *testing.T) {
	ctx := context.Background()

	images := map[int]*store.Image{
		1: {ID: 1, Path: "/1.jpg", MediaType: "image"},
		2: {ID: 2, Path: "/2.jpg", MediaType: "image"},
	}

	for _, tc := range []struct {
		name string
		pl   *store.Playlist
	}{
		{
			name: "time_of_day",
			pl: &store.Playlist{
				ID:   10,
				Name: "tod",
				Images: []store.PlaylistImage{
					{ImageID: 1, MediaType: "image", Time: intPtr(100)},
					{ImageID: 2, MediaType: "image", Time: intPtr(200)},
				},
				Configuration: store.PlaylistConfiguration{Type: "time_of_day", Order: "ordered"},
			},
		},
		{
			name: "day_of_week",
			pl: &store.Playlist{
				ID:   11,
				Name: "dow",
				Images: []store.PlaylistImage{
					{ImageID: 1, MediaType: "image"},
					{ImageID: 2, MediaType: "image"},
				},
				Configuration: store.PlaylistConfiguration{Type: "day_of_week", Order: "ordered"},
			},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			playlistStore := newInMemPlaylistStore(tc.pl)
			stateStore := newInMemStateStore()
			monMgr := &staticMonitorManager{monitors: []monitor.Monitor{{Name: "DP-1"}}}
			mgr := NewManager(
				playlistStore, stateStore, &noopHistoryStore{},
				&stubImageStore{images: images}, &noopMonitorStateStore{},
				testutil.NewRegistry(t, &recordingBackend{}), monMgr, &noopBus{}, nil, &noopConfig{},
			)

			require.NoError(t, mgr.Start(ctx, tc.pl.ID, monitor.Target{Monitors: []string{"DP-1"}}))

			err := mgr.Next(ctx, tc.pl.ID)
			require.Error(t, err)
			assert.True(t, errors.Is(err, ErrManualAdvanceNotAllowed))

			err = mgr.Previous(ctx, tc.pl.ID)
			require.Error(t, err)
			assert.True(t, errors.Is(err, ErrManualAdvanceNotAllowed))
		})
	}
}

func TestNextAll_MixedSkipsScheduleOnly(t *testing.T) {
	ctx := context.Background()

	images := map[int]*store.Image{
		1: {ID: 1, Path: "/1.jpg", MediaType: "image"},
		2: {ID: 2, Path: "/2.jpg", MediaType: "image"},
		3: {ID: 3, Path: "/3.jpg", MediaType: "image"},
		4: {ID: 4, Path: "/4.jpg", MediaType: "image"},
	}

	plTimer := &store.Playlist{
		ID:   1,
		Name: "timer",
		Images: []store.PlaylistImage{
			{ImageID: 1, MediaType: "image"},
			{ImageID: 2, MediaType: "image"},
		},
		Configuration: store.PlaylistConfiguration{Type: "timer", Interval: 3600, Order: "ordered"},
	}
	plTod := &store.Playlist{
		ID:   2,
		Name: "tod",
		Images: []store.PlaylistImage{
			{ImageID: 3, MediaType: "image", Time: intPtr(100)},
			{ImageID: 4, MediaType: "image", Time: intPtr(200)},
		},
		Configuration: store.PlaylistConfiguration{Type: "time_of_day", Order: "ordered"},
	}

	playlistStore := newInMemPlaylistStore(plTimer, plTod)
	stateStore := newInMemStateStore()
	monMgr := &staticMonitorManager{monitors: []monitor.Monitor{
		{Name: "DP-1"},
		{Name: "HDMI-A-1"},
	}}
	mgr := NewManager(
		playlistStore, stateStore, &noopHistoryStore{},
		&stubImageStore{images: images}, &noopMonitorStateStore{},
		testutil.NewRegistry(t, &recordingBackend{}), monMgr, &noopBus{}, nil, &noopConfig{},
	)

	require.NoError(t, mgr.Start(ctx, 1, monitor.Target{Monitors: []string{"DP-1"}}))
	require.NoError(t, mgr.Start(ctx, 2, monitor.Target{Monitors: []string{"HDMI-A-1"}}))

	n, err := mgr.NextAll(ctx)
	require.NoError(t, err)
	assert.Equal(t, 1, n)
}

func TestNextAll_AllSchedulePlaylistsReturnsErr(t *testing.T) {
	ctx := context.Background()

	images := map[int]*store.Image{
		1: {ID: 1, Path: "/1.jpg", MediaType: "image"},
		2: {ID: 2, Path: "/2.jpg", MediaType: "image"},
		3: {ID: 3, Path: "/3.jpg", MediaType: "image"},
		4: {ID: 4, Path: "/4.jpg", MediaType: "image"},
	}

	a := &store.Playlist{
		ID:   1,
		Name: "a",
		Images: []store.PlaylistImage{
			{ImageID: 1, MediaType: "image", Time: intPtr(100)},
			{ImageID: 2, MediaType: "image", Time: intPtr(200)},
		},
		Configuration: store.PlaylistConfiguration{Type: "time_of_day", Order: "ordered"},
	}
	b := &store.Playlist{
		ID:   2,
		Name: "b",
		Images: []store.PlaylistImage{
			{ImageID: 3, MediaType: "image", Time: intPtr(300)},
			{ImageID: 4, MediaType: "image", Time: intPtr(400)},
		},
		Configuration: store.PlaylistConfiguration{Type: "time_of_day", Order: "ordered"},
	}

	playlistStore := newInMemPlaylistStore(a, b)
	stateStore := newInMemStateStore()
	monMgr := &staticMonitorManager{monitors: []monitor.Monitor{
		{Name: "DP-1"},
		{Name: "HDMI-A-1"},
	}}
	mgr := NewManager(
		playlistStore, stateStore, &noopHistoryStore{},
		&stubImageStore{images: images}, &noopMonitorStateStore{},
		testutil.NewRegistry(t, &recordingBackend{}), monMgr, &noopBus{}, nil, &noopConfig{},
	)

	require.NoError(t, mgr.Start(ctx, 1, monitor.Target{Monitors: []string{"DP-1"}}))
	require.NoError(t, mgr.Start(ctx, 2, monitor.Target{Monitors: []string{"HDMI-A-1"}}))

	_, err := mgr.NextAll(ctx)
	require.Error(t, err)
	assert.True(t, errors.Is(err, ErrManualAdvanceNotAllowed))
}

func TestNextAll_NoActivePlaylists(t *testing.T) {
	ctx := context.Background()
	pl := &store.Playlist{
		ID:   1,
		Name: "x",
		Images: []store.PlaylistImage{
			{ImageID: 1, MediaType: "image"},
		},
		Configuration: store.PlaylistConfiguration{Type: "timer", Interval: 60, Order: "ordered"},
	}
	mgr := NewManager(
		newInMemPlaylistStore(pl), newInMemStateStore(), &noopHistoryStore{},
		&stubImageStore{images: map[int]*store.Image{1: {ID: 1, Path: "/1.jpg", MediaType: "image"}}},
		&noopMonitorStateStore{},
		testutil.NewRegistry(t, &recordingBackend{}),
		&staticMonitorManager{monitors: []monitor.Monitor{{Name: "DP-1"}}},
		&noopBus{}, nil, &noopConfig{},
	)
	n, err := mgr.NextAll(ctx)
	require.NoError(t, err)
	assert.Equal(t, 0, n)
}

func TestJumpTo(t *testing.T) {
	ctx := context.Background()
	images := map[int]*store.Image{}
	pl := &store.Playlist{
		ID:            10,
		Name:          "timer",
		Configuration: store.PlaylistConfiguration{Type: "timer", Interval: 300, Order: "ordered"},
	}
	for id := 1; id <= 4; id++ {
		images[id] = &store.Image{ID: id, Path: "/x.jpg", MediaType: "image"}
		pl.Images = append(pl.Images, store.PlaylistImage{ImageID: id, MediaType: "image"})
	}
	stateStore := newInMemStateStore()
	mgr := NewManager(
		newInMemPlaylistStore(pl), stateStore, &noopHistoryStore{},
		&stubImageStore{images: images}, &noopMonitorStateStore{},
		testutil.NewRegistry(t, &recordingBackend{}),
		&staticMonitorManager{monitors: []monitor.Monitor{{Name: "DP-1"}}}, &noopBus{}, nil, &noopConfig{},
	)
	require.Error(t, mgr.JumpTo(ctx, pl.ID, 3), "not running")
	require.NoError(t, mgr.Start(ctx, pl.ID, monitor.Target{Monitors: []string{"DP-1"}}))
	defer mgr.StopAll()

	require.NoError(t, mgr.JumpTo(ctx, pl.ID, 3))
	assert.Equal(t, 3, stateStore.GetActivePlaylistByID(pl.ID).CurrentImageID)
	require.NoError(t, mgr.Next(ctx, pl.ID))
	assert.Equal(t, 4, stateStore.GetActivePlaylistByID(pl.ID).CurrentImageID)

	require.Error(t, mgr.JumpTo(ctx, pl.ID, 99))
	assert.Equal(t, 4, stateStore.GetActivePlaylistByID(pl.ID).CurrentImageID)
}

func TestPauseAllAndResumeAll_SkipPlaylistsAlreadyThere(t *testing.T) {
	ctx := context.Background()
	mgr, playlistStore, stateStore := newTargetTestManager(t, "DP-1", "DP-2")
	second := *playlistStore.playlists[1]
	second.ID = 2
	playlistStore.playlists[2] = &second
	require.NoError(t, mgr.Start(ctx, 1, monitor.Target{Monitors: []string{"DP-1"}}))
	require.NoError(t, mgr.Start(ctx, 2, monitor.Target{Monitors: []string{"DP-2"}}))
	defer mgr.StopAll()

	require.NoError(t, mgr.Pause(ctx, 1))
	assert.Equal(t, 1, mgr.PauseAll(ctx))
	for id := range 2 {
		inst := stateStore.GetActivePlaylistByID(id + 1)
		assert.True(t, inst.Paused)
		assert.Nil(t, inst.NextChangeAt)
		assert.True(t, playlistStore.playbacks[id+1].Paused)
	}

	assert.Equal(t, 2, mgr.ResumeAll(ctx))
	assert.Equal(t, 0, mgr.ResumeAll(ctx))
	assert.NotNil(t, stateStore.GetActivePlaylistByID(1).NextChangeAt)
}

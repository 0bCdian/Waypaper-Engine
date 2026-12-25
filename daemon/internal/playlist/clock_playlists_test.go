package playlist

import (
	"context"
	"testing"
	"testing/synctest"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/testutil"
)

var displayOne = monitor.Target{Monitors: []string{"DP-1"}}

// newClockManager has one playlist of seven images. Image n is shown on weekday n, or
// from hour n*3 on.
func newClockManager(t *testing.T, playlistType string, playback *store.PlaylistPlayback) (*Manager, *recordingBackend, *inMemStateStore) {
	images := map[int]*store.Image{}
	pl := &store.Playlist{
		ID:            1,
		Name:          "clock",
		Configuration: store.PlaylistConfiguration{Type: playlistType},
		Playback:      playback,
	}
	for id := range 7 {
		minutes := id * 180
		images[id] = &store.Image{ID: id, Path: string(rune('0' + id)), MediaType: "image"}
		pl.Images = append(pl.Images, store.PlaylistImage{ImageID: id, MediaType: "image", Time: &minutes})
	}
	backend := &recordingBackend{}
	stateStore := newInMemStateStore()
	mgr := NewManager(
		newInMemPlaylistStore(pl), stateStore, &noopHistoryStore{},
		&stubImageStore{images: images}, &noopMonitorStateStore{},
		testutil.NewRegistry(t, backend),
		&staticMonitorManager{monitors: []monitor.Monitor{{Name: "DP-1"}}}, &noopBus{}, nil, &noopConfig{},
	)
	return mgr, backend, stateStore
}

func (b *recordingBackend) shown() []string {
	b.mu.Lock()
	defer b.mu.Unlock()
	var paths []string
	for _, call := range b.calls {
		paths = append(paths, call.Outputs[0].Content.Path())
	}
	return paths
}

func TestClockPlaylists_ApplyEachImageOnce(t *testing.T) {
	tests := []struct {
		playlistType string
		runFor       time.Duration
		want         []string
	}{
		{"time_of_day", 6 * time.Hour, []string{"3", "4", "5"}},
		{"day_of_week", 48 * time.Hour, []string{"1", "2", "3"}},
	}
	for _, tt := range tests {
		t.Run(tt.playlistType, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				monday := at(20, 10, 0)
				time.Sleep(time.Until(monday))
				savedElsewhere := &store.PlaylistPlayback{CurrentIndex: 6}
				mgr, backend, stateStore := newClockManager(t, tt.playlistType, savedElsewhere)
				defer mgr.StopAll()

				require.NoError(t, mgr.Start(context.Background(), 1, displayOne))
				wait(tt.runFor)

				assert.Equal(t, tt.want, backend.shown())
				inst := stateStore.GetActivePlaylistByID(1)
				assert.True(t, inst.NextChangeAt.After(time.Now()))
			})
		})
	}
}

func TestClockPlaylists_RestoreShowsTheImageForNow(t *testing.T) {
	for playlistType, want := range map[string]string{"time_of_day": "3", "day_of_week": "1"} {
		t.Run(playlistType, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				time.Sleep(time.Until(at(20, 10, 0)))
				mgr, backend, stateStore := newClockManager(t, playlistType, &store.PlaylistPlayback{
					WasRunning: true, CurrentIndex: 6, Monitors: displayOne.Monitors,
				})
				defer mgr.StopAll()

				require.NoError(t, mgr.RestorePersistedRuns(context.Background()))
				wait(time.Hour)

				assert.Equal(t, []string{want}, backend.shown())
				assert.Equal(t, want, string(rune('0'+stateStore.GetActivePlaylistByID(1).CurrentImageID)))
			})
		})
	}
}

func TestClockPlaylists_RestorePausedKeepsTheSavedImage(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		mgr, backend, stateStore := newClockManager(t, "day_of_week", &store.PlaylistPlayback{
			WasRunning: true, CurrentIndex: 6, Paused: true, Monitors: displayOne.Monitors,
		})
		defer mgr.StopAll()

		require.NoError(t, mgr.RestorePersistedRuns(context.Background()))
		wait(48 * time.Hour)

		assert.Empty(t, backend.shown())
		inst := stateStore.GetActivePlaylistByID(1)
		assert.Equal(t, 6, inst.CurrentIndex)
		assert.Nil(t, inst.NextChangeAt)
	})
}

func TestClockPlaylists_SuspendAppliesTheRightImageOnce(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		time.Sleep(time.Until(at(20, 10, 0)))
		mgr, backend, _ := newClockManager(t, "time_of_day", nil)
		defer mgr.StopAll()
		require.NoError(t, mgr.Start(context.Background(), 1, displayOne))

		setWallClock(mgr.runs[1].sched, at(20, 16, 0))
		wait(10 * time.Minute)

		assert.Equal(t, []string{"3", "5"}, backend.shown())
	})
}

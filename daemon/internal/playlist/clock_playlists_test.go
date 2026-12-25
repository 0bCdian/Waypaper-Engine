package playlist

import (
	"context"
	"fmt"
	"testing"
	"testing/synctest"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
)

var displayOne = monitor.Target{Monitors: []string{"DP-1"}}

// newClockManager has one playlist of seven images. Image n is shown on weekday n, or
// from hour n*3 on.
func newClockManager(t *testing.T, playlistType string, playback *store.PlaylistPlayback) (*Manager, *recordingBackend) {
	pl := &store.Playlist{
		ID:            1,
		Name:          "clock",
		Configuration: store.PlaylistConfiguration{Type: playlistType},
		Playback:      playback,
	}
	for id := range 7 {
		minutes := id * 180
		pl.Images = append(pl.Images, store.PlaylistImage{ImageID: id, MediaType: "image", Time: &minutes})
	}
	mgr, _, backend := newTestManager(t, displayOne.Monitors, pl)
	return mgr, backend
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
		{"time_of_day", 6 * time.Hour, []string{"/3.jpg", "/4.jpg", "/5.jpg"}},
		{"day_of_week", 48 * time.Hour, []string{"/1.jpg", "/2.jpg", "/3.jpg"}},
	}
	for _, tt := range tests {
		t.Run(tt.playlistType, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				monday := at(20, 10, 0)
				time.Sleep(time.Until(monday))
				savedElsewhere := &store.PlaylistPlayback{CurrentIndex: 6}
				mgr, backend := newClockManager(t, tt.playlistType, savedElsewhere)
				defer mgr.StopAll()

				require.NoError(t, mgr.Start(context.Background(), 1, displayOne))
				wait(tt.runFor)

				assert.Equal(t, tt.want, backend.shown())
				inst := mgr.active.get(1)
				assert.True(t, inst.NextChangeAt.After(time.Now()))
			})
		})
	}
}

func TestClockPlaylists_RestoreShowsTheImageForNow(t *testing.T) {
	for playlistType, want := range map[string]int{"time_of_day": 3, "day_of_week": 1} {
		t.Run(playlistType, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				time.Sleep(time.Until(at(20, 10, 0)))
				mgr, backend := newClockManager(t, playlistType, &store.PlaylistPlayback{
					WasRunning: true, CurrentIndex: 6, Monitors: displayOne.Monitors,
				})
				defer mgr.StopAll()

				require.NoError(t, mgr.RestorePersistedRuns(context.Background()))
				wait(time.Hour)

				assert.Equal(t, []string{fmt.Sprintf("/%d.jpg", want)}, backend.shown())
				assert.Equal(t, want, mgr.active.get(1).CurrentImageID)
			})
		})
	}
}

func TestClockPlaylists_RestorePausedKeepsTheSavedImage(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		mgr, backend := newClockManager(t, "day_of_week", &store.PlaylistPlayback{
			WasRunning: true, CurrentIndex: 6, Paused: true, Monitors: displayOne.Monitors,
		})
		defer mgr.StopAll()

		require.NoError(t, mgr.RestorePersistedRuns(context.Background()))
		wait(48 * time.Hour)

		assert.Empty(t, backend.shown())
		inst := mgr.active.get(1)
		assert.Equal(t, 6, inst.CurrentIndex)
		assert.Nil(t, inst.NextChangeAt)
	})
}

func TestClockPlaylists_SuspendAppliesTheRightImageOnce(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		time.Sleep(time.Until(at(20, 10, 0)))
		mgr, backend := newClockManager(t, "time_of_day", nil)
		defer mgr.StopAll()
		require.NoError(t, mgr.Start(context.Background(), 1, displayOne))

		setWallClock(mgr.runs[1].sched, at(20, 16, 0))
		wait(10 * time.Minute)

		assert.Equal(t, []string{"/3.jpg", "/5.jpg"}, backend.shown())
	})
}

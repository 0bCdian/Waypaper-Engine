package playlist

import (
	"runtime"
	"slices"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/store"
)

func TestBuildTimeSlots(t *testing.T) {
	min60 := 60
	min120 := 120

	pl := &store.Playlist{
		Images: []store.PlaylistImage{
			{ImageID: 1, Time: &min60},
			{ImageID: 2, Time: nil},
			{ImageID: 3, Time: &min120},
		},
	}

	slots := buildTimeSlots(pl)
	require.Len(t, slots, 2)
	assert.Equal(t, TimeSlot{Minutes: 60, ImageIndex: 0}, slots[0])
	assert.Equal(t, TimeSlot{Minutes: 120, ImageIndex: 2}, slots[1])
}

func TestBuildTimeSlotsSortsByMinutes(t *testing.T) {
	min900 := 900
	min600 := 600
	pl := &store.Playlist{
		Images: []store.PlaylistImage{
			{ImageID: 11, Time: &min900},
			{ImageID: 22, Time: &min600},
		},
	}
	slots := buildTimeSlots(pl)
	require.Len(t, slots, 2)
	assert.Equal(t, TimeSlot{Minutes: 600, ImageIndex: 1}, slots[0])
	assert.Equal(t, TimeSlot{Minutes: 900, ImageIndex: 0}, slots[1])
}

func TestBuildTimeSlotsEmpty(t *testing.T) {
	pl := &store.Playlist{
		Images: []store.PlaylistImage{
			{ImageID: 1, Time: nil},
			{ImageID: 2, Time: nil},
		},
	}

	slots := buildTimeSlots(pl)
	assert.Empty(t, slots)
}

func TestNewSchedulerTypes(t *testing.T) {
	tests := []struct {
		name    string
		cfgType string
	}{
		{"timer", "timer"},
		{"time_of_day", "time_of_day"},
		{"day_of_week", "day_of_week"},
		{"manual", "manual"},
		{"unknown defaults to manual", "unknown"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			sched := NewScheduler(SchedulerConfig{
				Type:        tt.cfgType,
				Interval:    1,
				Order:       "ordered",
				TotalImages: 3,
				StartIndex:  0,
			})
			require.NotNil(t, sched)
		})
	}
}

func TestManualSchedulerNoOps(t *testing.T) {
	sched := NewScheduler(SchedulerConfig{
		Type:        "manual",
		TotalImages: 3,
		StartIndex:  1,
	})

	sched.Start(func(index int) int { return index })

	assert.Nil(t, sched.NextChangeAt())

	sched.Pause()
	sched.Resume()
	sched.Stop()
}

// startPlaylist reads NextChangeAt() right after Start().
func TestSchedulerPublishesNextChangeAtSynchronously(t *testing.T) {
	tests := []struct {
		name string
		cfg  SchedulerConfig
	}{
		{
			name: "timer",
			cfg:  SchedulerConfig{Type: "timer", Interval: 300, Order: "ordered", TotalImages: 3},
		},
		{
			name: "time_of_day",
			cfg: SchedulerConfig{Type: "time_of_day", TotalImages: 3, TimeSlots: []TimeSlot{
				{Minutes: 0, ImageIndex: 0},
				{Minutes: 600, ImageIndex: 1},
				{Minutes: 1200, ImageIndex: 2},
			}},
		},
		{
			name: "day_of_week",
			cfg:  SchedulerConfig{Type: "day_of_week", TotalImages: 7},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := NewScheduler(tt.cfg)
			t.Cleanup(s.Stop)

			s.Start(func(index int) int { return index })

			next := s.NextChangeAt()
			require.NotNil(t, next, "NextChangeAt must be populated before Start() returns")
			assert.True(t, next.After(time.Now().Add(-time.Second)),
				"NextChangeAt should be at or after now, got %v", next)
		})
	}
}

// Clients and the saved state compare this time with the wall clock, also after a suspend.
//
// A monotonic reading is observable in Time.String() as an "m=+..." suffix.
func TestNextChangeAtCarriesNoMonotonicReading(t *testing.T) {
	tests := []struct {
		name string
		cfg  SchedulerConfig
	}{
		{"timer", SchedulerConfig{Type: "timer", Interval: 1800, Order: "ordered", TotalImages: 3}},
		{"time_of_day", SchedulerConfig{Type: "time_of_day", TotalImages: 2, TimeSlots: []TimeSlot{
			{Minutes: 0, ImageIndex: 0}, {Minutes: 720, ImageIndex: 1},
		}}},
		{"day_of_week", SchedulerConfig{Type: "day_of_week", TotalImages: 7}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := NewScheduler(tt.cfg)
			t.Cleanup(s.Stop)
			s.Start(func(index int) int { return index })

			next := s.NextChangeAt()
			require.NotNil(t, next)
			assert.NotContains(t, next.String(), "m=+",
				"NextChangeAt must not carry a monotonic reading: it makes suspend undetectable")

			// Resume must republish a wall-only deadline too.
			s.Pause()
			s.Resume()
			if resumed := s.NextChangeAt(); resumed != nil {
				assert.NotContains(t, resumed.String(), "m=+",
					"NextChangeAt after Resume must not carry a monotonic reading")
			}
		})
	}
}

func at(day, hour, minute int) time.Time {
	return time.Date(2026, time.July, day, hour, minute, 0, 0, time.Local)
}

// setWallClock moves only the wall clock, as a suspend does.
func setWallClock(s Scheduler, wall time.Time) {
	auto := s.(*autoScheduler)
	offset := time.Until(wall)
	auto.mu.Lock()
	defer auto.mu.Unlock()
	auto.now = func() time.Time { return time.Now().Round(0).Add(offset) }
}

type rowRecorder struct {
	mu   sync.Mutex
	rows []int
}

func (r *rowRecorder) record(row int) int {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.rows = append(r.rows, row)
	return row
}

func (r *rowRecorder) all() []int {
	r.mu.Lock()
	defer r.mu.Unlock()
	return slices.Clone(r.rows)
}

func startRecording(t *testing.T, cfg SchedulerConfig) (Scheduler, *rowRecorder) {
	t.Helper()
	recorder := &rowRecorder{}
	s := NewScheduler(cfg)
	s.Start(recorder.record)
	t.Cleanup(s.Stop)
	return s, recorder
}

func wait(d time.Duration) {
	time.Sleep(d)
	synctest.Wait()
}

var orderedTimer = SchedulerConfig{Type: "timer", Interval: 60, Order: "ordered", TotalImages: 3}

func TestTimeSlotRow(t *testing.T) {
	slots := []TimeSlot{{Minutes: 480, ImageIndex: 2}, {Minutes: 720, ImageIndex: 0}, {Minutes: 1200, ImageIndex: 1}}
	assert.Equal(t, 1, timeSlotRow(slots, at(1, 7, 59)), "before the first slot yesterday's last one shows")
	assert.Equal(t, 2, timeSlotRow(slots, at(1, 8, 0)))
	assert.Equal(t, 0, timeSlotRow(slots, at(1, 19, 59)))
	assert.Equal(t, 1, timeSlotRow(slots, at(1, 23, 0)))
}

func TestWeekdayRow(t *testing.T) {
	wednesday := at(22, 12, 0)
	assert.Equal(t, 3, weekdayRow(7, wednesday))
	assert.Equal(t, 1, weekdayRow(2, wednesday), "later days reuse the last image")
}

func TestTimer_MovesOneRowPerInterval(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		_, rows := startRecording(t, orderedTimer)
		wait(59 * time.Second)
		assert.Empty(t, rows.all())
		wait(122 * time.Second)
		assert.Equal(t, []int{1, 2, 0}, rows.all())
	})
}

func TestTimer_RestoresSavedShuffle(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		_, rows := startRecording(t, SchedulerConfig{
			Type: "timer", Interval: 60, Order: "random", TotalImages: 3, StartIndex: 0, TimerIndices: []int{2, 0, 1},
		})
		wait(2 * time.Minute)
		assert.Equal(t, []int{1, 2}, rows.all())
	})
}

func TestTimer_PauseStopsAndResumeRestartsTheInterval(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		s, rows := startRecording(t, orderedTimer)
		wait(50 * time.Second)
		s.Pause()
		assert.Nil(t, s.NextChangeAt())
		wait(time.Hour)
		assert.Empty(t, rows.all())

		s.Resume()
		require.NotNil(t, s.NextChangeAt())
		assert.Equal(t, time.Minute, time.Until(*s.NextChangeAt()))
		wait(59 * time.Second)
		assert.Empty(t, rows.all())
		wait(time.Second)
		assert.Equal(t, []int{1}, rows.all())
	})
}

func TestTimer_StopEndsIt(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		s, rows := startRecording(t, orderedTimer)
		s.Stop()
		assert.Nil(t, s.NextChangeAt())
		wait(time.Hour)
		assert.Empty(t, rows.all())
	})
}

func TestTimer_ManualMoveRestartsTheIntervalFromItsRow(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		s, rows := startRecording(t, orderedTimer)
		wait(50 * time.Second)
		s.AfterManualNavigation(2)
		assert.Equal(t, time.Minute, time.Until(*s.NextChangeAt()))
		wait(time.Minute)
		assert.Equal(t, []int{0}, rows.all())
	})
}

func TestTimer_ManualMoveDuringAChangeWins(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		s := NewScheduler(SchedulerConfig{Type: "timer", Interval: 60, Order: "ordered", TotalImages: 5})
		s.Start(func(row int) int {
			go s.AfterManualNavigation(3)
			for range 100 {
				runtime.Gosched()
			}
			return row
		})
		defer s.Stop()
		wait(time.Minute)

		_, position, _ := TimerTraversalSnapshot(s)
		assert.Equal(t, 3, position)
	})
}

func TestTimer_RetriesTheSameRowWhenNothingWasApplied(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		rows := &rowRecorder{}
		s := NewScheduler(orderedTimer)
		s.Start(func(row int) int {
			rows.record(row)
			if len(rows.all()) == 1 {
				return -1
			}
			return row
		})
		defer s.Stop()
		wait(time.Minute + checkInterval)
		assert.Equal(t, []int{1, 1}, rows.all())
		wait(time.Minute)
		assert.Equal(t, []int{1, 1, 2}, rows.all())
	})
}

func TestStartPausedShowsNothingUntilResumed(t *testing.T) {
	for _, playlistType := range []string{"timer", "day_of_week"} {
		synctest.Test(t, func(t *testing.T) {
			s, rows := startRecording(t, SchedulerConfig{Type: playlistType, Interval: 60, TotalImages: 7, StartPaused: true})
			assert.Nil(t, s.NextChangeAt())
			wait(48 * time.Hour)
			assert.Empty(t, rows.all())
		})
	}
}

func TestSuspend_CatchesUpOnce(t *testing.T) {
	slots := []TimeSlot{{Minutes: 480, ImageIndex: 0}, {Minutes: 720, ImageIndex: 1}, {Minutes: 1200, ImageIndex: 2}}
	tests := []struct {
		cfg  SchedulerConfig
		want int
	}{
		{SchedulerConfig{Type: "timer", Interval: 1800, Order: "ordered", TotalImages: 5}, 1},
		{SchedulerConfig{Type: "time_of_day", TotalImages: 3, TimeSlots: slots}, 2},
		{SchedulerConfig{Type: "day_of_week", TotalImages: 7}, 3},
	}
	for _, tt := range tests {
		t.Run(tt.cfg.Type, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				time.Sleep(time.Until(at(20, 9, 0)))
				s, rows := startRecording(t, tt.cfg)
				setWallClock(s, at(22, 21, 0))
				wait(checkInterval)
				assert.Equal(t, []int{tt.want}, rows.all())
				wait(20 * time.Minute)
				assert.Equal(t, []int{tt.want}, rows.all())
			})
		})
	}
}

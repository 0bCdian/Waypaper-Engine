package playlist

import (
	"runtime"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/store"
)

func TestFindClosestTimeSlot(t *testing.T) {
	now := time.Now()
	currentMinutes := now.Hour()*60 + now.Minute()

	tests := []struct {
		name     string
		slots    []TimeSlot
		expected int
	}{
		{
			name:     "empty slots returns 0",
			slots:    nil,
			expected: 0,
		},
		{
			name: "all slots in future wraps to last",
			slots: []TimeSlot{
				{Minutes: currentMinutes + 60, ImageIndex: 3},
				{Minutes: currentMinutes + 120, ImageIndex: 5},
			},
			expected: 5,
		},
		{
			name: "exact match on current time",
			slots: []TimeSlot{
				{Minutes: currentMinutes - 60, ImageIndex: 0},
				{Minutes: currentMinutes, ImageIndex: 1},
				{Minutes: currentMinutes + 60, ImageIndex: 2},
			},
			expected: 1,
		},
		{
			name: "between two slots returns earlier",
			slots: []TimeSlot{
				{Minutes: currentMinutes - 120, ImageIndex: 10},
				{Minutes: currentMinutes - 30, ImageIndex: 20},
				{Minutes: currentMinutes + 60, ImageIndex: 30},
			},
			expected: 20,
		},
		{
			name: "after all slots returns last",
			slots: []TimeSlot{
				{Minutes: currentMinutes - 180, ImageIndex: 0},
				{Minutes: currentMinutes - 60, ImageIndex: 1},
			},
			expected: 1,
		},
		{
			name: "single slot before now",
			slots: []TimeSlot{
				{Minutes: currentMinutes - 10, ImageIndex: 7},
			},
			expected: 7,
		},
		{
			name: "single slot after now wraps",
			slots: []TimeSlot{
				{Minutes: currentMinutes + 10, ImageIndex: 7},
			},
			expected: 7,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			result := findClosestTimeSlot(tt.slots)
			assert.Equal(t, tt.expected, result)
		})
	}
}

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

func TestComputeInitialState(t *testing.T) {
	t.Run("always start on first image", func(t *testing.T) {
		pl := &store.Playlist{
			Configuration: store.PlaylistConfiguration{
				Type:                    "timer",
				AlwaysStartOnFirstImage: true,
			},
			Images: []store.PlaylistImage{{ImageID: 1}, {ImageID: 2}},
		}
		_, idx := computeInitialState(pl)
		assert.Equal(t, 0, idx)
	})

	t.Run("timer type starts at 0", func(t *testing.T) {
		pl := &store.Playlist{
			Configuration: store.PlaylistConfiguration{
				Type: "timer",
			},
			Images: []store.PlaylistImage{{ImageID: 1}, {ImageID: 2}},
		}
		_, idx := computeInitialState(pl)
		assert.Equal(t, 0, idx)
	})

	t.Run("manual type starts at 0", func(t *testing.T) {
		pl := &store.Playlist{
			Configuration: store.PlaylistConfiguration{
				Type: "manual",
			},
			Images: []store.PlaylistImage{{ImageID: 1}, {ImageID: 2}},
		}
		_, idx := computeInitialState(pl)
		assert.Equal(t, 0, idx)
	})

	t.Run("day_of_week type uses current weekday", func(t *testing.T) {
		images := make([]store.PlaylistImage, 7)
		for i := range images {
			images[i] = store.PlaylistImage{ImageID: i + 1}
		}
		pl := &store.Playlist{
			Configuration: store.PlaylistConfiguration{
				Type: "day_of_week",
			},
			Images: images,
		}
		_, idx := computeInitialState(pl)
		expected := int(time.Now().Weekday())
		assert.Equal(t, expected, idx)
	})

	t.Run("day_of_week capped to image count", func(t *testing.T) {
		pl := &store.Playlist{
			Configuration: store.PlaylistConfiguration{
				Type: "day_of_week",
			},
			Images: []store.PlaylistImage{{ImageID: 1}},
		}
		_, idx := computeInitialState(pl)
		assert.Equal(t, 0, idx)
	})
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

func TestTimerSchedulerRestoreTraversal(t *testing.T) {
	restored := []int{2, 0, 1}
	sched := NewScheduler(SchedulerConfig{
		Type:         "timer",
		Interval:     1,
		Order:        "random",
		TotalImages:  3,
		StartIndex:   0,
		TimerIndices: restored,
		TimerCursor:  1,
	})
	idx, cur, ok := TimerTraversalSnapshot(sched)
	require.True(t, ok)
	assert.Equal(t, restored, idx)
	assert.Equal(t, 1, cur)

	ts := sched.(*timerScheduler)
	ts.interval = 25 * time.Millisecond
	tickCh := make(chan int, 2)
	sched.Start(func(i int) int { tickCh <- i; return i })
	select {
	case v := <-tickCh:
		assert.Equal(t, 1, v, "first tick should follow restored order after cursor")
	case <-time.After(400 * time.Millisecond):
		t.Fatal("timeout waiting for tick")
	}
	sched.Stop()
}

func TestTimerSchedulerStartAndTick(t *testing.T) {
	tickCh := make(chan int, 100)

	sched := NewScheduler(SchedulerConfig{
		Type:        "timer",
		Interval:    1,
		Order:       "ordered",
		TotalImages: 5,
		StartIndex:  0,
	})

	ts := sched.(*timerScheduler)
	ts.interval = 20 * time.Millisecond

	sched.Start(func(index int) int {
		tickCh <- index
		return index
	})
	defer sched.Stop()

	next := sched.NextChangeAt()
	require.NotNil(t, next, "NextChangeAt should be set after Start")

	select {
	case <-tickCh:
	case <-time.After(200 * time.Millisecond):
		t.Fatal("expected at least one tick within 200ms")
	}
}

func TestTimerSchedulerPauseStopsTicking(t *testing.T) {
	var count atomic.Int32

	sched := NewScheduler(SchedulerConfig{
		Type:        "timer",
		Interval:    1,
		Order:       "ordered",
		TotalImages: 5,
		StartIndex:  0,
	})

	ts := sched.(*timerScheduler)
	ts.interval = 10 * time.Millisecond

	sched.Start(func(index int) int {
		count.Add(1)
		return index
	})
	defer sched.Stop()

	time.Sleep(50 * time.Millisecond)
	sched.Pause()
	assert.Nil(t, sched.NextChangeAt(), "NextChangeAt should be nil after Pause")

	countBefore := count.Load()
	time.Sleep(50 * time.Millisecond)
	countAfter := count.Load()
	assert.Equal(t, countBefore, countAfter, "no ticks should occur while paused")
}

func TestTimerSchedulerResumeNextChangeAtImmediate(t *testing.T) {
	sched := NewScheduler(SchedulerConfig{
		Type:        "timer",
		Interval:    1,
		Order:       "ordered",
		TotalImages: 2,
		StartIndex:  0,
	})
	ts := sched.(*timerScheduler)
	ts.interval = 5 * time.Minute

	sched.Start(func(index int) int { return index })
	defer sched.Stop()

	sched.Pause()
	assert.Nil(t, sched.NextChangeAt())

	sched.Resume()
	n := sched.NextChangeAt()
	require.NotNil(t, n, "NextChangeAt must be set synchronously so API clients can show the timer")
	now := time.Now()
	assert.True(t, n.After(now) || n.Equal(now), "deadline should be in the near future")
	assert.Less(t, n.Sub(now), 6*time.Minute)
}

func TestTimerSchedulerStop(t *testing.T) {
	sched := NewScheduler(SchedulerConfig{
		Type:        "timer",
		Interval:    1,
		Order:       "ordered",
		TotalImages: 5,
		StartIndex:  0,
	})

	ts := sched.(*timerScheduler)
	ts.interval = 20 * time.Millisecond

	sched.Start(func(index int) int { return index })
	sched.Stop()
	assert.Nil(t, sched.NextChangeAt(), "NextChangeAt should be nil after Stop")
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

func TestTimerSchedulerTickCallbackMayCallNextChangeAt(t *testing.T) {
	sched := NewScheduler(SchedulerConfig{
		Type:        "timer",
		Interval:    1,
		Order:       "ordered",
		TotalImages: 2,
		StartIndex:  0,
	})
	ts := sched.(*timerScheduler)
	ts.interval = 25 * time.Millisecond

	finished := make(chan struct{})
	sched.Start(func(index int) int {
		_ = sched.NextChangeAt()
		close(finished)
		return index
	})
	defer sched.Stop()

	select {
	case <-finished:
	case <-time.After(400 * time.Millisecond):
		t.Fatal("deadlock: tick callback must not hold scheduler mutex (onTick calls NextChangeAt)")
	}
}

func TestTimerSchedulerAfterManualNavigationResetsDeadline(t *testing.T) {
	sched := NewScheduler(SchedulerConfig{
		Type:        "timer",
		Interval:    60,
		Order:       "ordered",
		TotalImages: 3,
		StartIndex:  0,
	})
	ts := sched.(*timerScheduler)
	ts.interval = 400 * time.Millisecond

	sched.Start(func(index int) int { return index })
	defer sched.Stop()

	n1 := sched.NextChangeAt()
	require.NotNil(t, n1)
	before := time.Now()
	sched.AfterManualNavigation(2)
	n2 := sched.NextChangeAt()
	require.NotNil(t, n2)
	assert.GreaterOrEqual(t, n2.Sub(before), 300*time.Millisecond,
		"manual navigation should restart the full interval from now")
}

func TestTimerSchedulerOrderedIndices(t *testing.T) {
	indices := make([]int, 0, 5)
	done := make(chan struct{})

	sched := NewScheduler(SchedulerConfig{
		Type:        "timer",
		Interval:    1,
		Order:       "ordered",
		TotalImages: 3,
		StartIndex:  0,
	})

	ts := sched.(*timerScheduler)
	ts.interval = 10 * time.Millisecond

	sched.Start(func(index int) int {
		indices = append(indices, index)
		if len(indices) >= 3 {
			close(done)
		}
		return index
	})
	defer sched.Stop()

	select {
	case <-done:
	case <-time.After(500 * time.Millisecond):
		t.Fatal("did not get 3 ticks in time")
	}

	assert.Equal(t, []int{1, 2, 0}, indices, "ordered scheduler should cycle through indices sequentially")
}

func TestTimerSchedulerDoesNotAdvanceWhenApplyFails(t *testing.T) {
	var mu sync.Mutex
	var seen []int
	done := make(chan struct{})
	var notifyOnce sync.Once

	sched := NewScheduler(SchedulerConfig{
		Type:        "timer",
		Interval:    1,
		Order:       "ordered",
		TotalImages: 2,
		StartIndex:  0,
	})

	ts := sched.(*timerScheduler)
	ts.interval = 15 * time.Millisecond

	sched.Start(func(idx int) int {
		mu.Lock()
		seen = append(seen, idx)
		failFirst := len(seen) == 1
		mu.Unlock()
		if failFirst {
			return -1
		}
		notifyOnce.Do(func() { close(done) })
		return idx
	})
	defer sched.Stop()

	select {
	case <-done:
	case <-time.After(400 * time.Millisecond):
		t.Fatal("timeout waiting for successful tick after failed apply")
	}

	mu.Lock()
	defer mu.Unlock()
	require.GreaterOrEqual(t, len(seen), 2)
	assert.Equal(t, 1, seen[0])
	assert.Equal(t, 1, seen[1], "failed timer tick must retry same playlist index")
}

func TestTimerReconcileSchedulerConfig_ordered(t *testing.T) {
	start, idx, cur := timerReconcileSchedulerConfig("ordered", 5, 3)
	assert.Equal(t, 3, start)
	assert.Nil(t, idx)
	assert.Equal(t, 0, cur)
}

func TestTimerReconcileSchedulerConfig_ordered_clampsRow(t *testing.T) {
	start, idx, cur := timerReconcileSchedulerConfig("ordered", 3, 99)
	assert.Equal(t, 2, start)
	assert.Nil(t, idx)
	assert.Equal(t, 0, cur)
}

func TestTimerReconcileSchedulerConfig_random_alignsRow(t *testing.T) {
	n := 12
	row := 7
	for range 80 {
		_, indices, cur := timerReconcileSchedulerConfig("random", n, row)
		require.Len(t, indices, n)
		seen := make(map[int]bool, n)
		for _, v := range indices {
			assert.False(t, seen[v], "permutation duplicate %d", v)
			seen[v] = true
		}
		assert.Equal(t, row, indices[cur], "cursor must point at current playlist row")
	}
}

func TestTimerReconcileSchedulerConfig_empty(t *testing.T) {
	start, idx, cur := timerReconcileSchedulerConfig("ordered", 0, 0)
	assert.Equal(t, 0, start)
	assert.Nil(t, idx)
	assert.Equal(t, 0, cur)
}

// Regression: startPlaylist reads NextChangeAt() synchronously right after Start().
// time_of_day and day_of_week used to populate it inside their goroutine, so the
// active playlist instance was stored with next_change_at=nil — no progress bar in
// the UI and missedEventChecker permanently short-circuited.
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

// Regression: timer playlists had no missed-event recovery. After a system
// suspend the monotonic timer has not elapsed but the persisted wall-clock
// NextChangeAt is far in the past, leaving the rotation stalled.
func TestMissedEventRecoveryCoversTimerPlaylists(t *testing.T) {
	assert.True(t, playlistTypeNeedsMissedEventChecker("timer"))
	assert.True(t, playlistTypeNeedsMissedEventChecker("time_of_day"))
	assert.True(t, playlistTypeNeedsMissedEventChecker("day_of_week"))
	assert.False(t, playlistTypeNeedsMissedEventChecker("manual"))
	assert.False(t, playlistTypeNeedsMissedEventChecker(""))
}

// Regression: Resume() used to spawn a second loop goroutine while the original
// stayed parked on a stopped timer, leaking one goroutine per pause/resume cycle
// and racing on s.timer between the parked reader and the new writer.
func TestPauseResumeDoesNotLeakSchedulerGoroutines(t *testing.T) {
	tests := []struct {
		name string
		cfg  SchedulerConfig
	}{
		{
			name: "time_of_day",
			cfg: SchedulerConfig{Type: "time_of_day", TotalImages: 2, TimeSlots: []TimeSlot{
				{Minutes: 0, ImageIndex: 0},
				{Minutes: 720, ImageIndex: 1},
			}},
		},
		{
			name: "day_of_week",
			cfg:  SchedulerConfig{Type: "day_of_week", TotalImages: 7},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			before := runtime.NumGoroutine()

			s := NewScheduler(tt.cfg)
			s.Start(func(index int) int { return index })

			for range 20 {
				s.Pause()
				s.Resume()
			}
			time.Sleep(100 * time.Millisecond)

			during := runtime.NumGoroutine()
			assert.LessOrEqual(t, during-before, 4,
				"20 pause/resume cycles leaked %d goroutines", during-before)

			s.Stop()
			// Stop must drain every goroutine the scheduler owns.
			deadline := time.Now().Add(2 * time.Second)
			for time.Now().Before(deadline) {
				if runtime.NumGoroutine() <= before+1 {
					return
				}
				time.Sleep(20 * time.Millisecond)
			}
			assert.LessOrEqual(t, runtime.NumGoroutine()-before, 1,
				"scheduler goroutines still running after Stop()")
		})
	}
}

// Regression: dayOfWeekScheduler.Start fired its callback from a goroutine before
// startPlaylist could call Pause(), so a playlist restored in the paused state
// applied a wallpaper anyway — racing the concurrent wallpaper.Restore.
func TestStartPausedSuppressesInitialCallback(t *testing.T) {
	var calls atomic.Int32

	s := NewScheduler(SchedulerConfig{
		Type:        "day_of_week",
		TotalImages: 7,
		StartPaused: true,
	})
	t.Cleanup(s.Stop)

	s.Start(func(index int) int {
		calls.Add(1)
		return index
	})

	time.Sleep(150 * time.Millisecond)

	assert.Equal(t, int32(0), calls.Load(),
		"a scheduler started paused must not fire its initial callback")
	assert.Nil(t, s.NextChangeAt(),
		"a paused scheduler must not advertise a next change time")
}

// The unpaused path must keep firing immediately for today's weekday.
func TestDayOfWeekFiresImmediatelyWhenNotPaused(t *testing.T) {
	var calls atomic.Int32

	s := NewScheduler(SchedulerConfig{Type: "day_of_week", TotalImages: 7})
	t.Cleanup(s.Stop)

	s.Start(func(index int) int {
		calls.Add(1)
		return index
	})

	require.Eventually(t, func() bool { return calls.Load() == 1 },
		2*time.Second, 20*time.Millisecond,
		"day_of_week must apply today's slide on start")
	assert.NotNil(t, s.NextChangeAt())
}

// Behavioural companion to TestMissedEventRecoveryCoversTimerPlaylists: assert the
// recovery actually computes the right slide, not just that the watchdog is wired.
// A timer has no wall-clock anchor, so it must step one slide from where the
// instance sits rather than resetting to row 0.
func TestMissedEventTargetIndex(t *testing.T) {
	timerPl := &store.Playlist{
		Images: []store.PlaylistImage{
			{ImageID: 10}, {ImageID: 11}, {ImageID: 12},
		},
		Configuration: store.PlaylistConfiguration{Type: "timer", Interval: 60, Order: "ordered"},
	}

	t.Run("timer advances one slide from the current row", func(t *testing.T) {
		inst := &store.ActivePlaylistInstance{
			ActivePlaylistState: store.ActivePlaylistState{CurrentIndex: 1, CurrentImageID: 11},
		}
		idx, ok := missedEventTargetIndex(timerPl, inst, []int{0, 1, 2}, time.Now())
		require.True(t, ok)
		assert.Equal(t, 2, idx, "must step forward, not reset to 0")
	})

	t.Run("timer wraps at the end of the playlist", func(t *testing.T) {
		inst := &store.ActivePlaylistInstance{
			ActivePlaylistState: store.ActivePlaylistState{CurrentIndex: 2, CurrentImageID: 12},
		}
		idx, ok := missedEventTargetIndex(timerPl, inst, []int{0, 1, 2}, time.Now())
		require.True(t, ok)
		assert.Equal(t, 0, idx)
	})

	t.Run("day_of_week re-derives from the wall clock", func(t *testing.T) {
		pl := &store.Playlist{
			Images:        make([]store.PlaylistImage, 7),
			Configuration: store.PlaylistConfiguration{Type: "day_of_week"},
		}
		inst := &store.ActivePlaylistInstance{
			ActivePlaylistState: store.ActivePlaylistState{CurrentIndex: 0},
		}
		wednesday := time.Date(2026, 7, 22, 12, 0, 0, 0, time.Local)
		idx, ok := missedEventTargetIndex(pl, inst, []int{0, 1, 2}, wednesday)
		require.True(t, ok)
		assert.Equal(t, 3, idx, "Wednesday is weekday 3")
	})

	t.Run("manual playlists have nothing to recover to", func(t *testing.T) {
		pl := &store.Playlist{
			Images:        []store.PlaylistImage{{ImageID: 1}},
			Configuration: store.PlaylistConfiguration{Type: "manual"},
		}
		inst := &store.ActivePlaylistInstance{}
		_, ok := missedEventTargetIndex(pl, inst, []int{0, 1, 2}, time.Now())
		assert.False(t, ok)
	})

	t.Run("empty playlist is not recoverable", func(t *testing.T) {
		_, ok := missedEventTargetIndex(&store.Playlist{
			Configuration: store.PlaylistConfiguration{Type: "timer"},
		}, &store.ActivePlaylistInstance{}, nil, time.Now())
		assert.False(t, ok)
	})
}

// Regression: Go compares two time.Time values via their monotonic readings when
// BOTH carry one, ignoring the wall clock entirely. CLOCK_MONOTONIC does not
// advance while the machine is suspended, so missedEventChecker — whose entire
// purpose is detecting a transition missed across a suspend — was structurally
// blind to it. Deadlines leaving a scheduler must therefore be wall-clock only.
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

// missedEventDue must answer on wall-clock time so a suspend is visible.
func TestMissedEventDue(t *testing.T) {
	const grace = 30 * time.Second

	t.Run("nil deadline is never due", func(t *testing.T) {
		assert.False(t, missedEventDue(nil, time.Now(), grace))
	})

	t.Run("deadline in the future is not due", func(t *testing.T) {
		next := time.Now().Add(10 * time.Minute)
		assert.False(t, missedEventDue(&next, time.Now(), grace))
	})

	t.Run("deadline just passed is within the grace window", func(t *testing.T) {
		next := time.Now().Add(-5 * time.Second)
		assert.False(t, missedEventDue(&next, time.Now(), grace))
	})

	t.Run("deadline long past is due", func(t *testing.T) {
		next := time.Now().Add(-8 * time.Hour)
		assert.True(t, missedEventDue(&next, time.Now(), grace))
	})

	t.Run("answer does not depend on monotonic readings", func(t *testing.T) {
		next := time.Now().Add(-8 * time.Hour)
		nowMono := time.Now()
		nowWall := nowMono.Round(0)
		assert.Equal(t,
			missedEventDue(&next, nowWall, grace),
			missedEventDue(&next, nowMono, grace),
			"a suspend-detection check must not change answer based on monotonic readings")
	})
}

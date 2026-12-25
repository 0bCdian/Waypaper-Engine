package playlist

import (
	"context"
	"math/rand"
	"slices"
	"sync"
	"time"
)

type Scheduler interface {
	// Start calls back with the playlist row to show. The callback returns the row it
	// applied, which differs when items are skipped, or -1 when nothing was applied.
	Start(callback func(index int) int)
	Stop()
	Pause()
	Resume()
	NextChangeAt() *time.Time
	AfterManualNavigation(playlistImageIndex int)
}

type SchedulerConfig struct {
	Type        string // "timer", "time_of_day", "day_of_week", "manual"
	Interval    int    // seconds (for "timer")
	Order       string // "ordered" or "random"
	TotalImages int
	StartIndex  int
	// TimeSlots maps image indices to minutes-since-midnight (for time_of_day).
	TimeSlots []TimeSlot
	// TimerIndices restores a saved shuffle; nil builds a new play order.
	TimerIndices []int
	StartPaused  bool
}

// TimeSlot maps a minute-since-midnight to an image index.
type TimeSlot struct {
	Minutes    int
	ImageIndex int
}

func NewScheduler(cfg SchedulerConfig) Scheduler {
	if !changesByItself(cfg) {
		return manualScheduler{}
	}
	s := &autoScheduler{
		cfg:    cfg,
		now:    time.Now,
		wake:   make(chan struct{}, 1),
		paused: cfg.StartPaused,
	}
	s.ctx, s.stop = context.WithCancel(context.Background())
	if cfg.Type == "timer" {
		s.order = cfg.TimerIndices
		if s.order == nil {
			s.order = newPlayOrder(cfg)
		}
		s.position = slices.Index(s.order, cfg.StartIndex)
	}
	return s
}

func changesByItself(cfg SchedulerConfig) bool {
	switch cfg.Type {
	case "timer", "day_of_week":
		return true
	case "time_of_day":
		return len(cfg.TimeSlots) > 0
	default:
		return false
	}
}

func newPlayOrder(cfg SchedulerConfig) []int {
	if cfg.Order == "random" {
		return rand.Perm(cfg.TotalImages)
	}
	return rowsInOrder(cfg.TotalImages)
}

func rowsInOrder(n int) []int {
	rows := make([]int, n)
	for i := range rows {
		rows[i] = i
	}
	return rows
}

// TimerTraversalSnapshot returns the play order of a timer and its position in it.
func TimerTraversalSnapshot(s Scheduler) ([]int, int, bool) {
	auto, ok := s.(*autoScheduler)
	if !ok || auto.order == nil {
		return nil, 0, false
	}
	auto.mu.Lock()
	defer auto.mu.Unlock()
	return slices.Clone(auto.order), auto.position, true
}

// checkInterval bounds how late a change can be after a suspend or a clock change,
// and how soon a failed change is tried again.
const checkInterval = 10 * time.Second

// autoScheduler changes the image whenever its deadline passes. A timer moves along its
// play order; time_of_day and day_of_week look up the row for the current time.
type autoScheduler struct {
	cfg      SchedulerConfig
	order    []int
	now      func() time.Time
	callback func(int) int
	ctx      context.Context
	stop     context.CancelFunc
	wake     chan struct{}

	// changing is held for a whole change, so a manual move waits for it and wins.
	changing sync.Mutex

	mu         sync.Mutex
	position   int
	paused     bool
	nextChange time.Time
}

func (s *autoScheduler) Start(callback func(int) int) {
	s.callback = callback
	s.mu.Lock()
	s.nextChange = s.deadlineAfter(s.now())
	s.mu.Unlock()
	go s.run()
}

func (s *autoScheduler) run() {
	for {
		s.changeIfDue()
		select {
		case <-s.ctx.Done():
			return
		case <-s.wake:
		case <-time.After(s.untilNextCheck()):
		}
	}
}

func (s *autoScheduler) changeIfDue() {
	s.changing.Lock()
	defer s.changing.Unlock()

	s.mu.Lock()
	now := s.now()
	if s.paused || s.remaining(now) > 0 {
		s.mu.Unlock()
		return
	}
	row := s.dueRow(now)
	s.nextChange = s.deadlineAfter(now)
	s.mu.Unlock()

	applied := s.callback(row)

	s.mu.Lock()
	defer s.mu.Unlock()
	if applied < 0 {
		s.nextChange = s.now().Add(checkInterval)
		return
	}
	s.position = slices.Index(s.order, applied)
}

func (s *autoScheduler) untilNextCheck() time.Duration {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.paused {
		return checkInterval
	}
	return min(s.remaining(s.now()), checkInterval)
}

// remaining takes the shorter of the monotonic and the wall clock wait: the first stands
// still during a suspend, the second grows when the clock is set back.
func (s *autoScheduler) remaining(now time.Time) time.Duration {
	return min(s.nextChange.Sub(now), wallClock(s.nextChange).Sub(now))
}

func (s *autoScheduler) dueRow(now time.Time) int {
	switch s.cfg.Type {
	case "time_of_day":
		return timeSlotRow(s.cfg.TimeSlots, now)
	case "day_of_week":
		return weekdayRow(s.cfg.TotalImages, now)
	default:
		return s.order[(s.position+1)%len(s.order)]
	}
}

func (s *autoScheduler) deadlineAfter(now time.Time) time.Time {
	switch s.cfg.Type {
	case "time_of_day":
		for _, slot := range s.cfg.TimeSlots {
			if start := minuteOfDay(now, 0, slot.Minutes); start.After(now) {
				return start
			}
		}
		return minuteOfDay(now, 1, s.cfg.TimeSlots[0].Minutes)
	case "day_of_week":
		return minuteOfDay(now, 1, 0)
	default:
		return now.Add(time.Duration(s.cfg.Interval) * time.Second)
	}
}

func (s *autoScheduler) AfterManualNavigation(playlistImageIndex int) {
	s.changing.Lock()
	defer s.changing.Unlock()
	s.mu.Lock()
	s.position = slices.Index(s.order, playlistImageIndex)
	s.nextChange = s.deadlineAfter(s.now())
	s.mu.Unlock()
	s.recheck()
}

func (s *autoScheduler) Stop() {
	s.Pause()
	s.stop()
}

func (s *autoScheduler) Pause() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.paused = true
}

func (s *autoScheduler) Resume() {
	s.mu.Lock()
	s.paused = false
	s.nextChange = s.deadlineAfter(s.now())
	s.mu.Unlock()
	s.recheck()
}

func (s *autoScheduler) recheck() {
	select {
	case s.wake <- struct{}{}:
	default:
	}
}

func (s *autoScheduler) NextChangeAt() *time.Time {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.paused {
		return nil
	}
	next := wallClock(s.nextChange)
	return &next
}

type manualScheduler struct{}

func (manualScheduler) Start(func(int) int)       {}
func (manualScheduler) Stop()                     {}
func (manualScheduler) Pause()                    {}
func (manualScheduler) Resume()                   {}
func (manualScheduler) NextChangeAt() *time.Time  { return nil }
func (manualScheduler) AfterManualNavigation(int) {}

// timeSlotRow returns the row of the latest slot that has started. Before the first slot
// of the day that is yesterday's last one. Slots must be sorted by time.
func timeSlotRow(slots []TimeSlot, now time.Time) int {
	for _, slot := range slices.Backward(slots) {
		if !minuteOfDay(now, 0, slot.Minutes).After(now) {
			return slot.ImageIndex
		}
	}
	return slots[len(slots)-1].ImageIndex
}

func weekdayRow(totalImages int, now time.Time) int {
	return min(int(now.Weekday()), totalImages-1)
}

func minuteOfDay(day time.Time, daysLater, minutes int) time.Time {
	return time.Date(day.Year(), day.Month(), day.Day()+daysLater, 0, minutes, 0, 0, day.Location())
}

// wallClock drops the monotonic reading, which would hide the time spent in a suspend.
func wallClock(t time.Time) time.Time {
	return t.Round(0)
}

package playlist

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sort"
	"sync"
	"time"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/config"
	"waypaper-engine/daemon/internal/events"
	"waypaper-engine/daemon/internal/image"
	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
)

// ErrManualAdvanceNotAllowed is returned for Next/Previous on playlists driven only by wall clock / weekday.
var ErrManualAdvanceNotAllowed = errors.New(
	"invalid action: next/previous is not supported for time_of_day or day_of_week playlists",
)

// playlistRun groups the scheduler and cancel func for a single Start() invocation.
type playlistRun struct {
	sched      Scheduler
	cancel     context.CancelFunc
	playCtx    context.Context
	playlistID int
	target     monitor.Target
}

// Manager handles playlist lifecycle: start, stop, pause, resume, next, previous.
type Manager struct {
	mu                sync.RWMutex
	playlistStore     store.PlaylistStore
	stateStore        store.StateStore
	historyStore      store.HistoryStore
	monitorStateStore store.MonitorStateStore
	registry          *backend.Registry
	monitorManager    monitor.MonitorManager
	bus               events.Bus
	splitter          *image.Splitter
	imageStore        store.ImageStore
	cfg               config.ConfigManager

	// runs tracks active playlist runs keyed by playlist ID.
	runs map[int]*playlistRun
}

// NewManager creates a new playlist manager with all required dependencies.
func NewManager(
	playlistStore store.PlaylistStore,
	stateStore store.StateStore,
	historyStore store.HistoryStore,
	imageStore store.ImageStore,
	monitorStateStore store.MonitorStateStore,
	registry *backend.Registry,
	monitorManager monitor.MonitorManager,
	bus events.Bus,
	splitter *image.Splitter,
	cfg config.ConfigManager,
) *Manager {
	return &Manager{
		playlistStore:     playlistStore,
		stateStore:        stateStore,
		historyStore:      historyStore,
		imageStore:        imageStore,
		monitorStateStore: monitorStateStore,
		registry:          registry,
		monitorManager:    monitorManager,
		bus:               bus,
		splitter:          splitter,
		cfg:               cfg,
		runs:              make(map[int]*playlistRun),
	}
}

// Start begins a playlist on the specified target monitor(s).
func (m *Manager) Start(ctx context.Context, playlistID int, target monitor.Target) error {
	return m.startPlaylist(ctx, playlistID, target, startOpts{})
}

// setSlotDeadline records when the current slide ends and stamps when it began,
// so the UI renders elapsed/total from the real slot window instead of guessing
// from whenever the renderer happened to connect. Wall clock only — see wallClock.
func setSlotDeadline(inst *store.ActivePlaylistInstance, next *time.Time) {
	inst.NextChangeAt = next
	if next == nil {
		inst.SlotStartedAt = nil
		return
	}
	now := time.Now().Round(0)
	inst.SlotStartedAt = &now
}

func (m *Manager) startPlaylist(ctx context.Context, playlistID int, target monitor.Target, opts startOpts) error {
	pl, err := m.playlistStore.GetByID(ctx, playlistID)
	if err != nil {
		return fmt.Errorf("playlist manager: load playlist: %w", err)
	}

	if len(pl.Images) == 0 {
		return fmt.Errorf("playlist manager: playlist %d has no images", playlistID)
	}

	monitors, err := m.connectedDeclaredMonitors(ctx, target.Monitors)
	if err != nil {
		return err
	}

	targetNames := monitorNameSet2(target.Monitors)
	for _, inst := range m.stateStore.GetActivePlaylists() {
		if inst.PlaylistID == playlistID || monitorsOverlap(inst.Monitors, targetNames) {
			id := inst.PlaylistID
			instCopy := inst
			m.persistPlaybackWithInst(ctx, id, &instCopy, false)
			m.stopPlaylist(id)
		}
	}

	if !opts.fromPersisted {
		m.cancelWaitingRuns(ctx, func(waiting []string) bool { return monitorsOverlap(waiting, targetNames) })
	}

	timeSlots, startIdx, tIdx, tCur := m.playlistStartIndices(pl, opts)
	applyRow := startIdx
	if len(tIdx) > 0 && tCur >= 0 && tCur < len(tIdx) {
		applyRow = tIdx[tCur]
	}

	resumePaused := opts.fromPersisted && pl.Playback != nil && pl.Playback.Paused

	sched := NewScheduler(SchedulerConfig{
		Type:         pl.Configuration.Type,
		Interval:     pl.Configuration.Interval,
		Order:        pl.Configuration.Order,
		TotalImages:  len(pl.Images),
		StartIndex:   startIdx,
		TimeSlots:    timeSlots,
		TimerIndices: tIdx,
		TimerCursor:  tCur,
		StartPaused:  resumePaused,
	})

	playCtx, playCancel := context.WithCancel(context.Background())

	run := &playlistRun{
		sched:      sched,
		cancel:     playCancel,
		playCtx:    playCtx,
		playlistID: pl.ID,
		target:     target,
	}

	m.mu.Lock()
	m.runs[pl.ID] = run
	m.mu.Unlock()

	if playlistTypeNeedsMissedEventChecker(pl.Configuration.Type) {
		go m.missedEventChecker(playCtx, pl.ID, target)
	}

	effectiveIdx := applyRow
	if !opts.fromPersisted {
		result, err := m.applyImage(ctx, pl, applyRow, target, compatForward)
		if err != nil {
			slog.Warn("playlist: failed to apply first image", "error", err)
		}
		if result.AppliedIndex >= 0 {
			effectiveIdx = result.AppliedIndex
		}
	}
	// On fromPersisted, wallpaper.Restore already set the wallpaper for each
	// monitor in monitor_state. Re-applying here races with that path and (in
	// wal-qt) can cause the second monitor's load to be dropped during
	// the retry-loop collision.

	sched.Start(func(index int) int {
		return m.onTick(playCtx, pl.ID, index, target)
	})
	sched.AfterManualNavigation(effectiveIdx)

	appliedNames := monitorNames(monitors)
	nextAt := sched.NextChangeAt()
	if resumePaused {
		nextAt = nil
	}
	instance := store.ActivePlaylistInstance{
		ActivePlaylistState: store.ActivePlaylistState{
			PlaylistID:   pl.ID,
			PlaylistName: pl.Name,
			PlaylistType: pl.Configuration.Type,
			TotalImages:  len(pl.Images),
			Paused:       resumePaused,
			StartedAt:    time.Now(),
		},
		Monitors:  append([]string(nil), target.Monitors...),
		AppliedTo: appliedNames,
		Extend:    target.Extend,
	}
	setSlotDeadline(&instance, nextAt)
	updateInstanceIndex(&instance, pl, effectiveIdx)
	m.stateStore.SetActivePlaylist(instance)

	if inst := m.stateStore.GetActivePlaylistByID(pl.ID); inst != nil {
		m.persistPlaybackWithInst(ctx, pl.ID, inst, true)
	}

	m.bus.Publish(events.Event{
		Type: events.PlaylistStarted,
		Data: map[string]any{
			"playlist_id":   pl.ID,
			"playlist_name": pl.Name,
			"monitors":      target.Monitors,
			"applied_to":    appliedNames,
			"extend":        target.Extend,
		},
	})

	slog.Info("playlist started", "id", pl.ID, "name", pl.Name, "monitors", target.Monitors, "applied_to", appliedNames)
	return nil
}

// Stop stops a playlist by its ID.
func (m *Manager) Stop(ctx context.Context, playlistID int) error {
	inst := m.stateStore.GetActivePlaylistByID(playlistID)
	if inst == nil {
		return fmt.Errorf("playlist manager: playlist %d is not running", playlistID)
	}

	instCopy := *inst
	m.persistPlaybackWithInst(ctx, playlistID, &instCopy, false)
	m.stopPlaylist(playlistID)

	m.bus.Publish(events.Event{
		Type: events.PlaylistStopped,
		Data: map[string]any{
			"playlist_id": playlistID,
		},
	})

	slog.Info("playlist stopped", "id", playlistID)
	return nil
}

// Pause pauses a running playlist.
func (m *Manager) Pause(ctx context.Context, playlistID int) error {
	m.mu.RLock()
	run, ok := m.runs[playlistID]
	m.mu.RUnlock()
	if !ok {
		return fmt.Errorf("playlist manager: playlist %d is not running", playlistID)
	}

	run.sched.Pause()

	m.stateStore.UpdateActivePlaylist(playlistID, func(inst *store.ActivePlaylistInstance) {
		inst.Paused = true
		setSlotDeadline(inst, nil)
	})

	if inst := m.stateStore.GetActivePlaylistByID(playlistID); inst != nil {
		m.persistPlaybackWithInst(ctx, playlistID, inst, true)
	}

	m.bus.Publish(events.Event{
		Type: events.PlaylistPaused,
		Data: map[string]any{"playlist_id": playlistID},
	})
	return nil
}

// Resume resumes a paused playlist.
func (m *Manager) Resume(ctx context.Context, playlistID int) error {
	m.mu.RLock()
	run, ok := m.runs[playlistID]
	m.mu.RUnlock()
	if !ok {
		return fmt.Errorf("playlist manager: playlist %d is not running", playlistID)
	}

	run.sched.Resume()
	nextChange := run.sched.NextChangeAt()

	m.stateStore.UpdateActivePlaylist(playlistID, func(inst *store.ActivePlaylistInstance) {
		inst.Paused = false
		setSlotDeadline(inst, nextChange)
	})

	if inst := m.stateStore.GetActivePlaylistByID(playlistID); inst != nil {
		m.persistPlaybackWithInst(ctx, playlistID, inst, true)
	}

	m.bus.Publish(events.Event{
		Type: events.PlaylistResumed,
		Data: map[string]any{"playlist_id": playlistID},
	})
	return nil
}

// StopAll stops all running playlists and returns the count of stopped instances.
// Playback on disk is marked was_running=false so a later daemon start does not auto-resume.
func (m *Manager) StopAll() int {
	ctx := context.Background()
	m.cancelWaitingRuns(ctx, func([]string) bool { return true })
	return m.stopAllPersistingWasRunning(ctx, false)
}

// Shutdown stops every running playlist during daemon teardown. Playback is saved with
// was_running=true so RestorePersistedRuns can restart them after reboot or process restart.
func (m *Manager) Shutdown(ctx context.Context) int {
	return m.stopAllPersistingWasRunning(ctx, true)
}

func (m *Manager) stopAllPersistingWasRunning(ctx context.Context, resumeAfterRestart bool) int {
	active := m.stateStore.GetActivePlaylists()
	count := 0
	for playlistID, inst := range active {
		instCopy := inst
		m.persistPlaybackWithInst(ctx, playlistID, &instCopy, resumeAfterRestart)
		m.stopPlaylist(playlistID)
		count++
	}
	// A shutdown is not a stop: these runs resume, and clients must not treat them as ended.
	if count > 0 && !resumeAfterRestart {
		m.bus.Publish(events.Event{
			Type: events.PlaylistStopped,
			Data: map[string]any{"action": "stop_all", "stopped": count},
		})
	}
	return count
}

// PauseAll pauses all running playlists and returns the count of paused instances.
func (m *Manager) PauseAll(ctx context.Context) int {
	active := m.stateStore.GetActivePlaylists()
	count := 0
	for playlistID, inst := range active {
		if inst.Paused {
			continue
		}
		m.mu.RLock()
		if run, ok := m.runs[playlistID]; ok {
			run.sched.Pause()
		}
		m.mu.RUnlock()

		m.stateStore.UpdateActivePlaylist(playlistID, func(inst *store.ActivePlaylistInstance) {
			inst.Paused = true
			setSlotDeadline(inst, nil)
		})
		if inst := m.stateStore.GetActivePlaylistByID(playlistID); inst != nil {
			m.persistPlaybackWithInst(ctx, playlistID, inst, true)
		}
		count++
	}
	if count > 0 {
		m.bus.Publish(events.Event{
			Type: events.PlaylistPaused,
			Data: map[string]any{"action": "pause_all", "paused": count},
		})
	}
	return count
}

// ResumeAll resumes all paused playlists and returns the count of resumed instances.
func (m *Manager) ResumeAll(ctx context.Context) int {
	active := m.stateStore.GetActivePlaylists()
	count := 0
	for playlistID, inst := range active {
		if !inst.Paused {
			continue
		}
		m.mu.RLock()
		run, ok := m.runs[playlistID]
		m.mu.RUnlock()
		if !ok {
			continue
		}

		run.sched.Resume()
		nextChange := run.sched.NextChangeAt()

		m.stateStore.UpdateActivePlaylist(playlistID, func(inst *store.ActivePlaylistInstance) {
			inst.Paused = false
			setSlotDeadline(inst, nextChange)
		})
		if inst := m.stateStore.GetActivePlaylistByID(playlistID); inst != nil {
			m.persistPlaybackWithInst(ctx, playlistID, inst, true)
		}
		count++
	}
	if count > 0 {
		m.bus.Publish(events.Event{
			Type: events.PlaylistResumed,
			Data: map[string]any{"action": "resume_all", "resumed": count},
		})
	}
	return count
}

// stopPlaylist tears down the scheduler and removes state for a playlist.
func (m *Manager) stopPlaylist(playlistID int) {
	m.mu.Lock()
	if run, ok := m.runs[playlistID]; ok {
		run.sched.Stop()
		run.cancel()
		delete(m.runs, playlistID)
	}
	m.mu.Unlock()

	m.stateStore.RemoveActivePlaylist(playlistID)
}

// ReconcileAfterPlaylistUpdate reloads the running timer playlist from the persisted document after PATCH.
// Maps the same slide onto the new images[] order (resolvePlaylistRowForPlayback), then
// timerReloadAfterPlaylistDocumentChange — same intent as legacy Node updatePlaylist() +
// timedPlaylist(firstPlay). No-op if not running; stops if doc is empty, not timer, or no active instance.
func (m *Manager) ReconcileAfterPlaylistUpdate(ctx context.Context, playlistID int) error {
	m.mu.RLock()
	run := m.runs[playlistID]
	m.mu.RUnlock()
	if run == nil {
		if inst := m.stateStore.GetActivePlaylistByID(playlistID); inst != nil {
			slog.Warn("playlist reconcile noop: active state but no scheduler run",
				"playlist_id", playlistID,
				"current_image_id", inst.CurrentImageID,
				"current_index", inst.CurrentIndex,
				"total_images", inst.TotalImages)
		} else {
			slog.Debug("playlist reconcile skipped",
				"playlist_id", playlistID,
				"reason", "playlist_not_running")
		}
		return nil
	}

	pl, err := m.playlistStore.GetByID(ctx, playlistID)
	if err != nil {
		return fmt.Errorf("playlist reconcile: load playlist: %w", err)
	}

	if len(pl.Images) == 0 {
		slog.Warn("playlist reconcile stopping run (empty playlist doc)",
			"playlist_id", playlistID)
		m.stopPlaylist(playlistID)
		return nil
	}

	if pl.Configuration.Type != "timer" {
		target := run.target
		slog.Info("playlist reconcile: restarting run after document update",
			"playlist_id", playlistID,
			"type", pl.Configuration.Type)
		m.stopPlaylist(playlistID)
		if err := m.startPlaylist(ctx, playlistID, target, startOpts{}); err != nil {
			return fmt.Errorf("playlist reconcile: restart after PATCH: %w", err)
		}
		return nil
	}

	inst := m.stateStore.GetActivePlaylistByID(playlistID)
	if inst == nil {
		slog.Warn("playlist reconcile stopping run (no active instance)",
			"playlist_id", playlistID)
		m.stopPlaylist(playlistID)
		return nil
	}

	anchorRow := resolvePlaylistRowForPlayback(inst, pl)
	return m.timerReloadAfterPlaylistDocumentChange(ctx, playlistID, pl, anchorRow, inst)
}

// computeInitialState returns the time slots and starting image index for a
// playlist, respecting AlwaysStartOnFirstImage and playlist type.
func computeInitialState(pl *store.Playlist) ([]TimeSlot, int) {
	var timeSlots []TimeSlot
	if pl.Configuration.Type == "time_of_day" {
		timeSlots = buildTimeSlots(pl)
	}

	if pl.Configuration.AlwaysStartOnFirstImage {
		return timeSlots, 0
	}

	switch pl.Configuration.Type {
	case "time_of_day":
		return timeSlots, findClosestTimeSlot(timeSlots)
	case "day_of_week":
		weekday := int(time.Now().Weekday())
		if weekday >= len(pl.Images) {
			return timeSlots, len(pl.Images) - 1
		}
		return timeSlots, weekday
	default:
		return timeSlots, 0
	}
}

// buildTimeSlots extracts TimeSlot entries from the playlist's images and sorts them
// by minutes ascending. findClosestTimeSlot and timeOfDayScheduler.nextTransition require
// this ordering (same assumption as legacy Node binary search on a time-sorted strip).
func buildTimeSlots(pl *store.Playlist) []TimeSlot {
	var slots []TimeSlot
	for i, pimg := range pl.Images {
		if pimg.Time != nil {
			slots = append(slots, TimeSlot{Minutes: *pimg.Time, ImageIndex: i})
		}
	}
	sort.Slice(slots, func(a, b int) bool {
		if slots[a].Minutes != slots[b].Minutes {
			return slots[a].Minutes < slots[b].Minutes
		}
		return slots[a].ImageIndex < slots[b].ImageIndex
	})
	return slots
}

// monitorNames extracts names from a list of monitors.
func monitorNames(monitors []monitor.Monitor) []string {
	names := make([]string, len(monitors))
	for i, mon := range monitors {
		names[i] = mon.Name
	}
	return names
}

// monitorNameSet2 builds a set from a string slice.
func monitorNameSet2(names []string) map[string]struct{} {
	s := make(map[string]struct{}, len(names))
	for _, n := range names {
		s[n] = struct{}{}
	}
	return s
}

// monitorsOverlap returns true if any monitor name in the instance's list
// is present in the target set.
func monitorsOverlap(instMonitors []string, targetSet map[string]struct{}) bool {
	for _, name := range instMonitors {
		if _, ok := targetSet[name]; ok {
			return true
		}
	}
	return false
}

// findClosestTimeSlot returns the image index for the time slot closest to
// (but not after) the current time. Uses binary search. Returns 0 if no
// slots or all slots are in the future (wraps to last slot).
func findClosestTimeSlot(slots []TimeSlot) int {
	if len(slots) == 0 {
		return 0
	}

	now := time.Now()
	currentMinutes := now.Hour()*60 + now.Minute()

	// Binary search for the latest slot that is <= currentMinutes.
	low, high := 0, len(slots)-1
	closestIdx := -1

	for low <= high {
		mid := (low + high) / 2
		if slots[mid].Minutes <= currentMinutes {
			closestIdx = mid
			low = mid + 1
		} else {
			high = mid - 1
		}
	}

	// If no slot before current time, wrap to last slot (yesterday's last slot).
	if closestIdx == -1 {
		closestIdx = len(slots) - 1
	}

	return slots[closestIdx].ImageIndex
}

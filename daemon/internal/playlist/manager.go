package playlist

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/config"
	"waypaper-engine/daemon/internal/events"
	"waypaper-engine/daemon/internal/image"
	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/wallpaper"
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
	registry          backend.Registry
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
	registry backend.Registry,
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
		if monitorsOverlap(inst.Monitors, targetNames) {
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

	sched.Start(func(index int) bool {
		return m.onTick(playCtx, pl.ID, index, target)
	})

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

// Next advances to the next image in the playlist.
func (m *Manager) Next(ctx context.Context, playlistID int) error {
	return m.movePlaylist(ctx, playlistID, compatForward, stepBy(1))
}

// Previous goes back to the previous image in the playlist.
func (m *Manager) Previous(ctx context.Context, playlistID int) error {
	return m.movePlaylist(ctx, playlistID, compatBackward, stepBy(-1))
}

func (m *Manager) JumpTo(ctx context.Context, playlistID, imageID int) error {
	return m.movePlaylist(ctx, playlistID, compatForward,
		func(_ *store.ActivePlaylistInstance, pl *store.Playlist) (int, error) {
			idx := slices.IndexFunc(pl.Images, func(img store.PlaylistImage) bool { return img.ImageID == imageID })
			if idx < 0 {
				return 0, fmt.Errorf("playlist manager: image %d is not in playlist %d", imageID, playlistID)
			}
			return idx, nil
		})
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
	if count > 0 {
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

// NextAll advances all running playlists and returns the count of advanced instances.
func (m *Manager) NextAll(ctx context.Context) (int, error) {
	active := m.stateStore.GetActivePlaylists()
	if len(active) == 0 {
		return 0, nil
	}
	count := 0
	notAllowed := 0
	for playlistID := range active {
		if err := m.Next(ctx, playlistID); err != nil {
			if errors.Is(err, ErrManualAdvanceNotAllowed) {
				notAllowed++
			}
			slog.Warn("next_all: failed to advance playlist", "playlist_id", playlistID, "error", err)
			continue
		}
		count++
	}
	if count == 0 {
		if notAllowed == len(active) {
			return 0, ErrManualAdvanceNotAllowed
		}
		return 0, fmt.Errorf("next_all: could not advance any playlist")
	}
	return count, nil
}

// PreviousAll reverses all running playlists and returns the count of reversed instances.
func (m *Manager) PreviousAll(ctx context.Context) (int, error) {
	active := m.stateStore.GetActivePlaylists()
	if len(active) == 0 {
		return 0, nil
	}
	count := 0
	notAllowed := 0
	for playlistID := range active {
		if err := m.Previous(ctx, playlistID); err != nil {
			if errors.Is(err, ErrManualAdvanceNotAllowed) {
				notAllowed++
			}
			slog.Warn("previous_all: failed to reverse playlist", "playlist_id", playlistID, "error", err)
			continue
		}
		count++
	}
	if count == 0 {
		if notAllowed == len(active) {
			return 0, ErrManualAdvanceNotAllowed
		}
		return 0, fmt.Errorf("previous_all: could not reverse any playlist")
	}
	return count, nil
}

type rowPicker func(inst *store.ActivePlaylistInstance, pl *store.Playlist) (int, error)

func stepBy(delta int) rowPicker {
	return func(inst *store.ActivePlaylistInstance, pl *store.Playlist) (int, error) {
		return advancePlaylistRow(inst, pl, delta), nil
	}
}

func (m *Manager) movePlaylist(ctx context.Context, playlistID int, walk compatWalk, pick rowPicker) error {
	inst := m.stateStore.GetActivePlaylistByID(playlistID)
	if inst == nil {
		return fmt.Errorf("playlist manager: playlist %d is not running", playlistID)
	}

	pl, err := m.playlistStore.GetByID(ctx, playlistID)
	if err != nil {
		return err
	}
	if len(pl.Images) == 0 {
		return fmt.Errorf("playlist manager: playlist %d has no images", playlistID)
	}

	if pl.Configuration.Type == "time_of_day" || pl.Configuration.Type == "day_of_week" {
		return ErrManualAdvanceNotAllowed
	}

	newIdx, err := pick(inst, pl)
	if err != nil {
		return err
	}
	playbackRow := resolvePlaylistRowForPlayback(inst, pl)
	slog.Debug("playlist manual advance",
		"playlist_id", playlistID,
		"stored_index", inst.CurrentIndex,
		"playback_row", playbackRow,
		"next_index", newIdx,
		"n_images", len(pl.Images),
		"selection_mode", m.cfg.GetSelectionMode())

	target := monitor.Target{Monitors: inst.Monitors, Extend: inst.Extend}
	result, applyErr := m.applyImage(ctx, pl, newIdx, target, walk)
	if applyErr != nil {
		return applyErr
	}
	if result.AppliedIndex < 0 {
		return nil
	}

	effectiveIdx := result.AppliedIndex

	m.mu.RLock()
	run, runOK := m.runs[playlistID]
	m.mu.RUnlock()
	if runOK && pl.Configuration.Type == "timer" {
		run.sched.AfterManualNavigation(effectiveIdx)
	}
	var nextChange *time.Time
	m.mu.RLock()
	if r2, ok := m.runs[playlistID]; ok {
		nextChange = r2.sched.NextChangeAt()
	}
	m.mu.RUnlock()

	m.stateStore.UpdateActivePlaylist(playlistID, func(inst *store.ActivePlaylistInstance) {
		updateInstanceIndex(inst, pl, effectiveIdx)
		inst.AppliedTo = result.Monitors
		if effectiveIdx > 0 && len(pl.Images) > 1 {
			pid := pl.Images[effectiveIdx-1].ImageID
			inst.PreviousImageID = &pid
		}
		setSlotDeadline(inst, nextChange)
	})

	m.persistPlayback(ctx, playlistID, true)

	m.bus.Publish(events.Event{
		Type: events.PlaylistImageChanged,
		Data: map[string]any{
			"playlist_id": playlistID,
			"image_index": effectiveIdx,
			"image_id":    pl.Images[effectiveIdx].ImageID,
			"monitors":    inst.Monitors,
		},
	})
	return nil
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

// onTick is called by the scheduler when it's time to change the wallpaper.
// Returns whether the slide was applied; the timer scheduler only advances traversal when true.
func (m *Manager) onTick(ctx context.Context, playlistID int, index int, target monitor.Target) bool {
	pl, err := m.playlistStore.GetByID(ctx, playlistID)
	if err != nil {
		slog.Warn("playlist tick: load playlist", "playlist_id", playlistID, "error", err)
		return false
	}
	if len(pl.Images) == 0 {
		return false
	}

	result, err := m.applyImage(ctx, pl, index, target, compatForward)
	if err != nil {
		slog.Warn("playlist tick: failed to apply image", "playlist_id", playlistID, "index", index, "error", err)
		return false
	}
	if result.AppliedIndex < 0 {
		slog.Debug("playlist timer tick not applied",
			"playlist_id", playlistID,
			"requested_index", index,
			"applied_index", result.AppliedIndex,
			"skipped_compat", result.Skipped)
		return false
	}

	effectiveIdx := result.AppliedIndex
	slog.Debug("playlist timer tick ok",
		"playlist_id", playlistID,
		"requested_index", index,
		"applied_index", effectiveIdx,
		"applied_image_id", pl.Images[effectiveIdx].ImageID,
		"selection_mode", m.cfg.GetSelectionMode())

	m.mu.RLock()
	var nextChange *time.Time
	if run, ok := m.runs[pl.ID]; ok {
		nextChange = run.sched.NextChangeAt()
	}
	m.mu.RUnlock()

	m.stateStore.UpdateActivePlaylist(pl.ID, func(inst *store.ActivePlaylistInstance) {
		updateInstanceIndex(inst, pl, effectiveIdx)
		inst.AppliedTo = result.Monitors
		setSlotDeadline(inst, nextChange)
	})

	m.persistPlayback(ctx, pl.ID, true)

	m.bus.Publish(events.Event{
		Type: events.PlaylistImageChanged,
		Data: map[string]any{
			"playlist_id": pl.ID,
			"image_index": effectiveIdx,
			"image_id":    pl.Images[effectiveIdx].ImageID,
			"monitors":    result.Monitors,
		},
	})
	return true
}

// compatWalk selects how findCompatibleIndex searches the playlist when some
// entries are not supported by the active backend. Forward matches timer/next
// (walk increasing indices from start); Backward matches previous (walk
// decreasing from start) so we land on the prior compatible item instead of
// wrapping forward to the current one.
type compatWalk int

const (
	compatForward compatWalk = iota
	compatBackward
)

// applyResult holds the outcome of a playlist image application attempt.
type applyResult struct {
	// AppliedIndex is the playlist index that was actually set, or -1 if nothing was applied.
	AppliedIndex int
	// Skipped is the count of items skipped due to backend incompatibility.
	Skipped int
	// Monitors names the connected monitors the image was applied to.
	Monitors []string
}

// applyImage resolves the next compatible image starting at index, applies it,
// and returns which index was actually applied. If no compatible item exists in
// the entire playlist, it publishes PlaylistNoCompatibleItem and returns
// AppliedIndex == -1 with a nil error (not a hard failure).
//
// In auto mode, the backend is resolved per item via PickBackend and switched
// transparently (no restore, no config persist).
func (m *Manager) applyImage(ctx context.Context, pl *store.Playlist, index int, target monitor.Target, walk compatWalk) (applyResult, error) {
	if index >= len(pl.Images) {
		return applyResult{AppliedIndex: -1}, fmt.Errorf("image index %d out of range (total: %d)", index, len(pl.Images))
	}

	monitors, err := m.connectedDeclaredMonitors(ctx, target.Monitors)
	if err != nil {
		return applyResult{AppliedIndex: -1}, err
	}
	mode := applyModeFor(target.Extend)

	selMode := m.cfg.GetSelectionMode()

	if selMode == "auto" {
		return m.applyImageAuto(ctx, pl, index, monitors, mode)
	}
	return m.applyImageFixed(ctx, pl, index, monitors, mode, walk)
}

func (m *Manager) applyImageFixed(ctx context.Context, pl *store.Playlist, index int, monitors []monitor.Monitor, mode monitor.MonitorMode, walk compatWalk) (applyResult, error) {
	activeBackend := m.registry.Active()
	if activeBackend == nil {
		return applyResult{AppliedIndex: -1}, fmt.Errorf("no active backend")
	}
	caps := activeBackend.Capabilities()

	resolvedIdx, skipped, skipItems := findCompatibleIndexWithWalk(ctx, pl, index, walk, caps, m.imageStore)
	if resolvedIdx < 0 {
		slog.Warn("playlist: no compatible item for active backend",
			"playlist_id", pl.ID,
			"backend", activeBackend.Name(),
		)
		m.bus.Publish(events.Event{
			Type: events.PlaylistNoCompatibleItem,
			Data: map[string]any{
				"playlist_id":   pl.ID,
				"playlist_name": pl.Name,
				"backend":       activeBackend.Name(),
				"total_images":  len(pl.Images),
			},
		})
		return applyResult{AppliedIndex: -1, Skipped: skipped}, nil
	}

	if skipped > 0 {
		slog.Info("playlist: skipped incompatible items",
			"playlist_id", pl.ID,
			"skipped", skipped,
			"backend", activeBackend.Name(),
			"applied_index", resolvedIdx,
		)
		skipPayload := make([]map[string]any, 0, len(skipItems))
		for _, it := range skipItems {
			skipPayload = append(skipPayload, map[string]any{
				"image_id":   it.ImageID,
				"media_type": it.MediaType,
				"slot_index": it.SlotIndex,
			})
		}
		m.bus.Publish(events.Event{
			Type: events.PlaylistSkippedIncompatible,
			Data: map[string]any{
				"playlist_id":   pl.ID,
				"playlist_name": pl.Name,
				"backend":       activeBackend.Name(),
				"skipped":       skipped,
				"applied_index": resolvedIdx,
				"skipped_items": skipPayload,
			},
		})
	}

	return m.doApply(ctx, pl, resolvedIdx, monitors, mode, skipped, activeBackend)
}

func (m *Manager) applyImageAuto(ctx context.Context, pl *store.Playlist, index int, monitors []monitor.Monitor, mode monitor.MonitorMode) (applyResult, error) {
	imgRef := pl.Images[index]
	mt := imgRef.MediaType
	if mt == "" {
		if img, err := m.imageStore.GetByID(ctx, imgRef.ImageID); err == nil && img != nil {
			mt = strings.ToLower(strings.TrimSpace(img.MediaType))
		}
	}

	prio := m.cfg.GetAutoPriorities()
	priorities := map[string][]string{
		"image": prio.Image,
		"video": prio.Video,
		"web":   prio.Web,
	}

	targetName, err := backend.PickBackend(m.registry, "auto", mt, priorities)
	if err != nil {
		slog.Warn("playlist auto: no backend for media", "media_type", mt, "error", err)
		m.bus.Publish(events.Event{
			Type: events.PlaylistNoCompatibleItem,
			Data: map[string]any{
				"playlist_id":   pl.ID,
				"playlist_name": pl.Name,
				"media_type":    mt,
				"total_images":  len(pl.Images),
			},
		})
		return applyResult{AppliedIndex: -1}, nil
	}

	activated, err := backend.SwitchActiveBackend(ctx, m.registry, targetName, m.cfg, backend.SwitchOpts{
		PersistConfig: false,
	})
	if err != nil {
		return applyResult{AppliedIndex: -1}, fmt.Errorf("auto switch to %s: %w", targetName, err)
	}

	return m.doApply(ctx, pl, index, monitors, mode, 0, activated)
}

func (m *Manager) doApply(ctx context.Context, pl *store.Playlist, index int, monitors []monitor.Monitor, mode monitor.MonitorMode, skipped int, b backend.Backend) (applyResult, error) {
	imgRef := pl.Images[index]
	img, err := m.imageStore.GetByID(ctx, imgRef.ImageID)
	if err != nil {
		return applyResult{AppliedIndex: -1, Skipped: skipped}, fmt.Errorf("load image %d: %w", imgRef.ImageID, err)
	}

	if err := wallpaper.Apply(ctx, wallpaper.ApplyOpts{
		Image:    img,
		Monitors: monitors,
		Mode:     mode,
		Source: store.HistorySource{
			Type:         "playlist",
			PlaylistID:   &pl.ID,
			PlaylistName: pl.Name,
		},
		Backend:           b,
		Splitter:          m.splitter,
		History:           m.historyStore,
		MonState:          m.monitorStateStore,
		State:             m.stateStore,
		VideoAudioDefault: wallpaper.VideoAudioDefaultFromCfg(m.cfg),
		HistoryLimit:      wallpaper.HistoryLimitFromCfg(m.cfg),
		Bus:               m.bus,
	}); err != nil {
		return applyResult{AppliedIndex: -1, Skipped: skipped}, err
	}

	return applyResult{AppliedIndex: index, Skipped: skipped, Monitors: monitorNames(monitors)}, nil
}

// skippedPlaylistItem describes one playlist entry that was not applied because
// the active backend does not support its media type.
type skippedPlaylistItem struct {
	ImageID   int
	MediaType string
	SlotIndex int
}

func resolvePlaylistImageMediaType(ctx context.Context, imgRef store.PlaylistImage, images store.ImageStore) string {
	mt := imgRef.MediaType
	if mt == "" {
		if img, err := images.GetByID(ctx, imgRef.ImageID); err == nil && img != nil {
			mt = strings.ToLower(strings.TrimSpace(img.MediaType))
		}
	}
	return mt
}

// findCompatibleIndex walks forward from start (used by tests and as a thin wrapper).
func findCompatibleIndex(ctx context.Context, pl *store.Playlist, start int, caps backend.Capabilities, images store.ImageStore) (idx int, skipped int) {
	idx, skipped, _ = findCompatibleIndexWithWalk(ctx, pl, start, compatForward, caps, images)
	return idx, skipped
}

// findCompatibleIndexWithWalk walks the playlist from start in the given
// direction, wrapping at most once. Returns the resolved index, skip count, and
// per-slot skip metadata for UI toasts, or (-1, n, items) if nothing is compatible.
func findCompatibleIndexWithWalk(ctx context.Context, pl *store.Playlist, start int, walk compatWalk, caps backend.Capabilities, images store.ImageStore) (idx int, skipped int, skippedItems []skippedPlaylistItem) {
	n := len(pl.Images)
	if n == 0 {
		return -1, 0, nil
	}
	start = ((start % n) + n) % n
	order := make([]int, n)
	if walk == compatForward {
		for i := range n {
			order[i] = (start + i) % n
		}
	} else {
		for i := range n {
			order[i] = (start - i + n) % n
		}
	}
	for i, candidate := range order {
		imgRef := pl.Images[candidate]
		mt := resolvePlaylistImageMediaType(ctx, imgRef, images)
		if backend.SupportsMedia(caps, mt) {
			return candidate, i, skippedItems
		}
		skippedItems = append(skippedItems, skippedPlaylistItem{
			ImageID:   imgRef.ImageID,
			MediaType: mt,
			SlotIndex: candidate,
		})
	}
	return -1, n, skippedItems
}

func (m *Manager) connectedDeclaredMonitors(ctx context.Context, declared []string) ([]monitor.Monitor, error) {
	connected, err := m.monitorManager.GetMonitors(ctx)
	if err != nil {
		return nil, fmt.Errorf("playlist manager: get monitors: %w", err)
	}
	declaredSet := monitorNameSet2(declared)
	var out []monitor.Monitor
	for _, mon := range connected {
		if _, ok := declaredSet[mon.Name]; ok {
			out = append(out, mon)
		}
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("playlist manager: none of the declared monitors %v is connected", declared)
	}
	return out, nil
}

func applyModeFor(extend bool) monitor.MonitorMode {
	if extend {
		return monitor.ModeExtend
	}
	return monitor.ModeClone
}

// missedEventChecker polls every 10 seconds to detect missed scheduler events
// (e.g. after system sleep/wake). If the expected next change time has passed
// by more than 30 seconds, it re-triggers the scheduler by computing the
// correct current image and applying it.
func (m *Manager) missedEventChecker(ctx context.Context, playlistID int, target monitor.Target) {
	ticker := time.NewTicker(10 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			inst := m.stateStore.GetActivePlaylistByID(playlistID)
			if inst == nil {
				return
			}
			if inst.Paused {
				continue
			}
			now := time.Now()
			if !missedEventDue(inst.NextChangeAt, now, missedEventGrace) {
				continue
			}
			if _, err := m.connectedDeclaredMonitors(ctx, target.Monitors); err != nil {
				continue
			}

			pl, loadErr := m.playlistStore.GetByID(ctx, playlistID)
			if loadErr != nil {
				slog.Warn("missed event: load playlist", "playlist_id", playlistID, "error", loadErr)
				continue
			}
			if len(pl.Images) == 0 {
				return
			}

			slog.Warn("missed event detected, re-triggering scheduler",
				"monitors", inst.Monitors,
				"expected_time", inst.NextChangeAt,
				"current_time", now,
				"playlist_id", playlistID,
				"playlist_type", pl.Configuration.Type,
			)

			newIdx, ok := missedEventTargetIndex(pl, inst, now)
			if !ok {
				continue
			}

			result, applyErr := m.applyImage(ctx, pl, newIdx, target, compatForward)
			if applyErr != nil {
				slog.Warn("missed event: failed to apply image", "error", applyErr)
				continue
			}
			if result.AppliedIndex < 0 {
				continue
			}

			effectiveIdx := result.AppliedIndex

			if pl.Configuration.Type == "timer" {
				m.mu.RLock()
				run, runOK := m.runs[playlistID]
				m.mu.RUnlock()
				if runOK {
					run.sched.AfterManualNavigation(effectiveIdx)
				}
			}

			m.mu.RLock()
			var nextChange *time.Time
			if run, ok := m.runs[playlistID]; ok {
				nextChange = run.sched.NextChangeAt()
			}
			m.mu.RUnlock()

			m.stateStore.UpdateActivePlaylist(playlistID, func(upd *store.ActivePlaylistInstance) {
				updateInstanceIndex(upd, pl, effectiveIdx)
				upd.AppliedTo = result.Monitors
				setSlotDeadline(upd, nextChange)
			})

			m.persistPlayback(ctx, playlistID, true)

			m.bus.Publish(events.Event{
				Type: events.PlaylistImageChanged,
				Data: map[string]any{
					"playlist_id": playlistID,
					"image_index": effectiveIdx,
					"image_id":    pl.Images[effectiveIdx].ImageID,
					"monitors":    inst.Monitors,
					"source":      "missed_event_recovery",
				},
			})
		}
	}
}

// missedEventGrace is how far past its deadline a transition must be before the
// watchdog treats it as missed rather than merely late.
const missedEventGrace = 30 * time.Second

// missedEventDue reports whether a transition is overdue by more than grace.
// Round(0) forces a wall-clock comparison; see wallClock.
func missedEventDue(nextChangeAt *time.Time, now time.Time, grace time.Duration) bool {
	if nextChangeAt == nil {
		return false
	}
	return now.Round(0).After(nextChangeAt.Round(0).Add(grace))
}

// missedEventTargetIndex computes which playlist row should be showing now for a
// run that missed its scheduled transition (typically because the machine was
// suspended and CLOCK_MONOTONIC did not advance). Returns false when the type
// does not self-advance and so has nothing to recover to.
//
// time_of_day and day_of_week re-derive their row from the wall clock. A timer
// has no wall-clock anchor, so it advances one slide from wherever the instance
// currently sits — the same step an on-time tick would have taken.
func missedEventTargetIndex(pl *store.Playlist, inst *store.ActivePlaylistInstance, now time.Time) (int, bool) {
	if pl == nil || inst == nil || len(pl.Images) == 0 {
		return 0, false
	}
	switch pl.Configuration.Type {
	case "time_of_day":
		return findClosestTimeSlot(buildTimeSlots(pl)), true
	case "day_of_week":
		return min(int(now.Weekday()), len(pl.Images)-1), true
	case "timer":
		return advancePlaylistRow(inst, pl, 1), true
	default:
		return 0, false
	}
}

// playlistTypeNeedsMissedEventChecker reports whether a playlist type needs the
// wall-clock watchdog. Every self-advancing type does: Go timers run on
// CLOCK_MONOTONIC, which does not advance across system suspend, so all three
// can silently miss their transition after a resume. Manual playlists never
// self-advance and are excluded.
func playlistTypeNeedsMissedEventChecker(playlistType string) bool {
	switch playlistType {
	case "timer", "time_of_day", "day_of_week":
		return true
	default:
		return false
	}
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

// updateInstanceIndex updates the navigation fields (CurrentIndex,
// CurrentImageID, NextImageID) on an ActivePlaylistInstance.
func updateInstanceIndex(inst *store.ActivePlaylistInstance, pl *store.Playlist, newIdx int) {
	inst.CurrentIndex = newIdx
	inst.CurrentImageID = pl.Images[newIdx].ImageID
	if len(pl.Images) > 1 {
		nid := pl.Images[(newIdx+1)%len(pl.Images)].ImageID
		inst.NextImageID = &nid
	}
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

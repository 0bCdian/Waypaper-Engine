package playlist

import (
	"context"
	"log/slog"
	"time"

	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
)

type startOpts struct {
	fromPersisted bool
}

func clampPlaylistIndex(idx, n int) int {
	if n <= 0 {
		return 0
	}
	if idx < 0 {
		return 0
	}
	if idx >= n {
		return n - 1
	}
	return idx
}

// resolvePlaylistRowForPlayback maps the in-memory cursor onto pl.Images after the playlist document
// changed (new order / inserts). Prefer the slot where CurrentImageID appears in the new slice so the
// same wallpaper stays current (PATCH reload); if that id was removed, fall back to clamp(CurrentIndex).
func resolvePlaylistRowForPlayback(inst *store.ActivePlaylistInstance, pl *store.Playlist) int {
	n := len(pl.Images)
	if n == 0 || inst == nil {
		return 0
	}
	want := inst.CurrentImageID
	for i := range pl.Images {
		if pl.Images[i].ImageID == want {
			return i
		}
	}
	return clampPlaylistIndex(inst.CurrentIndex, n)
}

func followsClock(pl *store.Playlist) bool {
	return pl.Configuration.Type == "time_of_day" || pl.Configuration.Type == "day_of_week"
}

// startPosition returns the row a run starts on and the saved shuffle it continues, if any.
// A paused run comes back on its saved row even if the clock has moved on.
func startPosition(pl *store.Playlist, opts startOpts, now time.Time) (row int, shuffle []int) {
	pb := pl.Playback
	resumePaused := opts.fromPersisted && pb != nil && pb.Paused
	if followsClock(pl) && !resumePaused {
		if pl.Configuration.Type == "day_of_week" {
			return weekdayRow(len(pl.Images), now), nil
		}
		if slots := buildTimeSlots(pl); len(slots) > 0 {
			return timeSlotRow(slots, now), nil
		}
		return 0, nil
	}
	if pb == nil || (pl.Configuration.AlwaysStartOnFirstImage && !opts.fromPersisted) {
		return 0, nil
	}
	if pl.Configuration.Order == "random" && len(pb.TimerIndices) == len(pl.Images) {
		shuffle = pb.TimerIndices
	}
	return clampPlaylistIndex(pb.CurrentIndex, len(pl.Images)), shuffle
}

func (m *Manager) buildPlayback(inst *store.ActivePlaylistInstance, pl *store.Playlist, run *playlistRun, wasRunning bool) *store.PlaylistPlayback {
	pb := &store.PlaylistPlayback{
		WasRunning:   wasRunning,
		CurrentIndex: resolvePlaylistRowForPlayback(inst, pl),
		Paused:       inst.Paused,
		Monitors:     append([]string(nil), inst.Monitors...),
		Extend:       inst.Extend,
	}
	if pl.Configuration.Type == "timer" && pl.Configuration.Order == "random" && run != nil {
		idx, _, ok := TimerTraversalSnapshot(run.sched)
		if ok && len(idx) == len(pl.Images) {
			pb.TimerIndices = idx
		}
	}
	return pb
}

func (m *Manager) persistPlaybackWithInst(ctx context.Context, playlistID int, inst *store.ActivePlaylistInstance, wasRunning bool) {
	if inst == nil {
		return
	}
	pl, err := m.playlistStore.GetByID(ctx, playlistID)
	if err != nil {
		slog.Warn("playlist persist: load playlist failed", "playlist_id", playlistID, "error", err)
		return
	}
	m.mu.RLock()
	run := m.runs[playlistID]
	m.mu.RUnlock()
	pb := m.buildPlayback(inst, pl, run, wasRunning)
	if err := m.playlistStore.SavePlaybackState(ctx, playlistID, pb); err != nil {
		slog.Warn("playlist persist: save failed", "playlist_id", playlistID, "error", err)
	}
}

func (m *Manager) persistPlayback(ctx context.Context, playlistID int, wasRunning bool) {
	inst := m.stateStore.GetActivePlaylistByID(playlistID)
	m.persistPlaybackWithInst(ctx, playlistID, inst, wasRunning)
}

// RestorePersistedRuns starts every playlist whose playback.was_running is true.
// Graceful daemon shutdown uses Manager.Shutdown, which persists was_running=true before
// stopping runs. API StopAll persists was_running=false so explicit stop-all does not resume.
func (m *Manager) RestorePersistedRuns(ctx context.Context) error {
	playlists, err := m.playlistStore.GetAll(ctx)
	if err != nil {
		return err
	}
	for i := range playlists {
		pl := &playlists[i]
		if pl.Playback == nil || !pl.Playback.WasRunning || len(pl.Images) == 0 {
			continue
		}
		if m.anyMonitorInUse(pl.Playback.Monitors) {
			continue
		}
		target := monitor.Target{Monitors: pl.Playback.Monitors, Extend: pl.Playback.Extend}
		if err := m.startPlaylist(ctx, pl.ID, target, startOpts{fromPersisted: true}); err != nil {
			slog.Warn("playlist restore failed", "playlist_id", pl.ID, "error", err)
		}
	}
	return nil
}

// cancelWaitingRuns keeps playlists that wait for a monitor from starting once it connects.
func (m *Manager) cancelWaitingRuns(ctx context.Context, matches func(monitors []string) bool) {
	playlists, err := m.playlistStore.GetAll(ctx)
	if err != nil {
		slog.Warn("playlist: cancel waiting runs", "error", err)
		return
	}
	active := m.stateStore.GetActivePlaylists()
	for _, pl := range playlists {
		if _, isActive := active[pl.ID]; isActive || pl.Playback == nil || !pl.Playback.WasRunning || !matches(pl.Playback.Monitors) {
			continue
		}
		playback := *pl.Playback
		playback.WasRunning = false
		if err := m.playlistStore.SavePlaybackState(ctx, pl.ID, &playback); err != nil {
			slog.Warn("playlist: cancel waiting run", "playlist_id", pl.ID, "error", err)
		}
	}
}

func (m *Manager) anyMonitorInUse(names []string) bool {
	for _, inst := range m.stateStore.GetActivePlaylists() {
		if overlaps(inst.Monitors, names) {
			return true
		}
	}
	return false
}

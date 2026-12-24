package playlist

import (
	"context"
	"log/slog"
	"time"

	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
)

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

			newIdx, ok := missedEventTargetIndex(pl, inst, m.playOrder(pl), now)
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

			m.moveScheduler(playlistID, result.AppliedIndex)
			m.recordImageChange(ctx, pl, result, "missed_event_recovery")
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
func missedEventTargetIndex(pl *store.Playlist, inst *store.ActivePlaylistInstance, order []int, now time.Time) (int, bool) {
	if pl == nil || inst == nil || len(pl.Images) == 0 {
		return 0, false
	}
	switch pl.Configuration.Type {
	case "time_of_day":
		return findClosestTimeSlot(buildTimeSlots(pl)), true
	case "day_of_week":
		return min(int(now.Weekday()), len(pl.Images)-1), true
	case "timer":
		return advancePlaylistRow(inst, pl, order, 1), true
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

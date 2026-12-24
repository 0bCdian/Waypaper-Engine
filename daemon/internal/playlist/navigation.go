package playlist

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"

	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
)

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
		func(_ *store.ActivePlaylistInstance, pl *store.Playlist, _ []int) (int, error) {
			idx := slices.IndexFunc(pl.Images, func(img store.PlaylistImage) bool { return img.ImageID == imageID })
			if idx < 0 {
				return 0, fmt.Errorf("playlist manager: image %d is not in playlist %d", imageID, playlistID)
			}
			return idx, nil
		})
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

type rowPicker func(inst *store.ActivePlaylistInstance, pl *store.Playlist, order []int) (int, error)

func stepBy(delta int) rowPicker {
	return func(inst *store.ActivePlaylistInstance, pl *store.Playlist, order []int) (int, error) {
		return advancePlaylistRow(inst, pl, order, delta), nil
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

	newIdx, err := pick(inst, pl, m.playOrder(pl))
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

	m.moveScheduler(playlistID, result.AppliedIndex)
	m.recordImageChange(ctx, pl, result, "")
	return nil
}

func (m *Manager) moveScheduler(playlistID, row int) {
	m.mu.RLock()
	run, ok := m.runs[playlistID]
	m.mu.RUnlock()
	if ok {
		run.sched.AfterManualNavigation(row)
	}
}

// playOrder lists the playlist rows in the order the running scheduler plays them.
func (m *Manager) playOrder(pl *store.Playlist) []int {
	m.mu.RLock()
	run := m.runs[pl.ID]
	m.mu.RUnlock()
	if run != nil {
		if order, _, ok := TimerTraversalSnapshot(run.sched); ok && len(order) == len(pl.Images) {
			return order
		}
	}
	order := make([]int, len(pl.Images))
	for i := range order {
		order[i] = i
	}
	return order
}

// advancePlaylistRow is Next/Previous stepping along the play order; uses the same row resolution as
// PATCH reload so CurrentIndex and CurrentImageID stay aligned after reorder.
func advancePlaylistRow(inst *store.ActivePlaylistInstance, pl *store.Playlist, order []int, delta int) int {
	n := len(order)
	if n == 0 {
		return 0
	}
	position := slices.Index(order, resolvePlaylistRowForPlayback(inst, pl))
	return order[(position+delta+n)%n]
}

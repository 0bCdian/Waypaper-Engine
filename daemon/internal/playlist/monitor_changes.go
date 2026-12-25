package playlist

import (
	"context"
	"log/slog"
	"slices"

	"waypaper-engine/daemon/internal/monitor"
)

// MonitorsConnected starts the persisted runs that were waiting for a monitor, and
// brings the connected monitors up to date with playlists that moved on without them.
func (m *Manager) MonitorsConnected(ctx context.Context, names []string) {
	if err := m.RestorePersistedRuns(ctx); err != nil {
		slog.Warn("playlist: resume after monitor connected", "error", err)
	}

	for playlistID, inst := range m.active.all() {
		missedBy := func(name string) bool {
			return slices.Contains(names, name) && !slices.Contains(inst.AppliedTo, name)
		}
		if slices.ContainsFunc(inst.Monitors, missedBy) {
			m.reapplyCurrentImage(ctx, playlistID, &inst)
		}
	}
}

func (m *Manager) reapplyCurrentImage(ctx context.Context, playlistID int, inst *ActivePlaylistInstance) {
	pl, err := m.playlistStore.GetByID(ctx, playlistID)
	if err != nil {
		slog.Warn("playlist: reapply current image", "playlist_id", playlistID, "error", err)
		return
	}
	target := monitor.Target{Monitors: inst.Monitors, Extend: inst.Extend}
	result, err := m.applyImage(ctx, pl, resolvePlaylistRowForPlayback(inst, pl), target, compatForward)
	if err != nil {
		slog.Warn("playlist: reapply current image", "playlist_id", playlistID, "error", err)
		return
	}
	if result.AppliedIndex < 0 {
		return
	}
	m.active.update(playlistID, func(upd *ActivePlaylistInstance) {
		upd.AppliedTo = result.Monitors
	})
}

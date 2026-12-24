package playlist

import (
	"context"
	"log/slog"
	"slices"

	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
)

// MonitorsConnected starts the persisted runs that were waiting for a monitor, and
// brings the connected monitors up to date with playlists that moved on without them.
func (m *Manager) MonitorsConnected(ctx context.Context, names []string) {
	alreadyActive := m.stateStore.GetActivePlaylists()
	if err := m.RestorePersistedRuns(ctx); err != nil {
		slog.Warn("playlist: resume after monitor connected", "error", err)
	}

	connected := monitorNameSet2(names)
	for playlistID, inst := range m.stateStore.GetActivePlaylists() {
		missedBy := func(name string) bool {
			_, isConnected := connected[name]
			return isConnected && !slices.Contains(inst.AppliedTo, name)
		}
		_, wasActive := alreadyActive[playlistID]
		// The other types either tick as soon as they start or resume on the image already restored.
		resumedByClock := !wasActive && inst.PlaylistType == "time_of_day"
		if resumedByClock || slices.ContainsFunc(inst.Monitors, missedBy) {
			m.reapplyCurrentImage(ctx, playlistID, &inst)
		}
	}
}

func (m *Manager) reapplyCurrentImage(ctx context.Context, playlistID int, inst *store.ActivePlaylistInstance) {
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
	m.stateStore.UpdateActivePlaylist(playlistID, func(upd *store.ActivePlaylistInstance) {
		upd.AppliedTo = result.Monitors
	})
}

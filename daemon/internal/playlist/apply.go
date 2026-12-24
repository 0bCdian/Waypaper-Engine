package playlist

import (
	"context"
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"time"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/events"
	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/wallpaper"
)

// onTick is called by the scheduler when it's time to change the wallpaper.
// Returns the applied row, or -1 when nothing was applied so the timer scheduler retries it.
func (m *Manager) onTick(ctx context.Context, playlistID int, index int, target monitor.Target) int {
	pl, err := m.playlistStore.GetByID(ctx, playlistID)
	if err != nil {
		slog.Warn("playlist tick: load playlist", "playlist_id", playlistID, "error", err)
		return -1
	}
	if len(pl.Images) == 0 {
		return -1
	}

	result, err := m.applyImage(ctx, pl, index, target, compatForward)
	if err != nil {
		slog.Warn("playlist tick: failed to apply image", "playlist_id", playlistID, "index", index, "error", err)
		return -1
	}
	if result.AppliedIndex < 0 {
		slog.Debug("playlist timer tick not applied",
			"playlist_id", playlistID,
			"requested_index", index,
			"applied_index", result.AppliedIndex,
			"skipped_compat", result.Skipped)
		return -1
	}

	effectiveIdx := result.AppliedIndex
	slog.Debug("playlist timer tick ok",
		"playlist_id", playlistID,
		"requested_index", index,
		"applied_index", effectiveIdx,
		"applied_image_id", pl.Images[effectiveIdx].ImageID,
		"selection_mode", m.cfg.GetSelectionMode())

	m.recordImageChange(ctx, pl, result, "")
	return effectiveIdx
}

// recordImageChange saves the image a running playlist now shows and tells clients.
// source is empty for ordinary changes.
func (m *Manager) recordImageChange(ctx context.Context, pl *store.Playlist, result applyResult, source string) {
	m.mu.RLock()
	var nextChange *time.Time
	if run, ok := m.runs[pl.ID]; ok {
		nextChange = run.sched.NextChangeAt()
	}
	m.mu.RUnlock()

	m.stateStore.UpdateActivePlaylist(pl.ID, func(inst *store.ActivePlaylistInstance) {
		updateInstanceIndex(inst, pl, result.AppliedIndex)
		inst.AppliedTo = result.Monitors
		setSlotDeadline(inst, nextChange)
	})

	m.persistPlayback(ctx, pl.ID, true)

	data := map[string]any{
		"playlist_id": pl.ID,
		"image_index": result.AppliedIndex,
		"image_id":    pl.Images[result.AppliedIndex].ImageID,
		"monitors":    result.Monitors,
	}
	if source != "" {
		data["source"] = source
	}
	m.bus.Publish(events.Event{Type: events.PlaylistImageChanged, Data: data})
}

// updateInstanceIndex updates CurrentIndex and CurrentImageID on an ActivePlaylistInstance.
func updateInstanceIndex(inst *store.ActivePlaylistInstance, pl *store.Playlist, newIdx int) {
	inst.CurrentIndex = newIdx
	inst.CurrentImageID = pl.Images[newIdx].ImageID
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

	resolvedIdx, skipped, skipItems := findCompatibleIndexWithWalk(ctx, pl, m.playOrder(pl), index, walk, caps, m.imageStore)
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
	mt := resolvePlaylistImageMediaType(ctx, pl.Images[index], m.imageStore)
	targetName, err := backend.PickBackend(m.registry, "auto", mt, m.cfg.GetAutoPriorities())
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

// findCompatibleIndexWithWalk walks the play order from the start row in the given
// direction, wrapping at most once. Returns the resolved index, skip count, and
// per-slot skip metadata for UI toasts, or (-1, n, items) if nothing is compatible.
func findCompatibleIndexWithWalk(ctx context.Context, pl *store.Playlist, order []int, start int, walk compatWalk, caps backend.Capabilities, images store.ImageStore) (idx int, skipped int, skippedItems []skippedPlaylistItem) {
	n := len(order)
	position := slices.Index(order, start)
	for i := range n {
		candidate := order[(position+i)%n]
		if walk == compatBackward {
			candidate = order[(position-i+n)%n]
		}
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

package wallpaper

import (
	"context"
	"errors"
	"fmt"
	"os"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/image"
	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
)

// SkipKind classifies why a monitor row was excluded from a Snapshot.
type SkipKind string

const (
	SkipMonitorDisconnected SkipKind = "monitor_disconnected"
	SkipImageMissing        SkipKind = "image_missing" // db row gone or file gone
	SkipManifestUnreadable  SkipKind = "manifest_unreadable"
	SkipSplitFailed         SkipKind = "split_failed"
	SkipKindUnsupported     SkipKind = "content_kind_unsupported"
)

// SkipReason records why a specific monitor row was excluded from the Snapshot.
type SkipReason struct {
	MonitorName string
	ImageID     int // 0 if unknown
	Kind        SkipKind
	Detail      string
}

// assignment groups monitor_state rows that share the same image and mode.
type assignment struct {
	imageID int
	path    string // set for files outside the gallery, whose image ID is 0
	mode    string // raw string from MonitorState.Mode
	rows    []store.MonitorState
}

// BuildSnapshot maps persisted monitor_state rows to a backend.Snapshot.
//
// Disconnected monitors, missing images, unsupported content kinds, and split
// failures are recorded in the returned []SkipReason rather than surfaced as
// errors. The error return is reserved for infrastructure failures (e.g. the
// image store is unreachable).
func BuildSnapshot(
	ctx context.Context,
	states []store.MonitorState,
	connected map[string]monitor.Monitor,
	images store.ImageStore,
	splitter *image.Splitter,
	activeBackend backend.Backend,
	videoAudioDefault bool,
) (backend.Snapshot, []SkipReason, error) {
	// Defensive: monitor_state should hold one row per monitor, but a historical
	// non-atomic upsert could leave duplicates. Keep the newest row per monitor so
	// a single monitor never receives two conflicting Outputs.
	states = dedupeStatesByMonitor(states)

	// --- Step 1: group rows by (image_id, mode) ---
	type assignKey struct {
		imageID int
		path    string
		mode    string
	}
	seen := make(map[assignKey]int) // key → index into assignments
	assignments := make([]assignment, 0)

	for _, s := range states {
		k := assignKey{imageID: s.ImageID, mode: s.Mode}
		if s.ImageID == 0 {
			k.path = s.ImagePath
		}
		idx, exists := seen[k]
		if !exists {
			idx = len(assignments)
			seen[k] = idx
			assignments = append(assignments, assignment{
				imageID: s.ImageID,
				path:    k.path,
				mode:    s.Mode,
			})
		}
		assignments[idx].rows = append(assignments[idx].rows, s)
	}

	caps := activeBackend.Capabilities()

	var snap backend.Snapshot
	var skips []SkipReason

	// --- Step 2: process each assignment ---
	for _, asgn := range assignments {
		// 2a. Filter to connected monitors.
		var connectedRows []store.MonitorState
		for _, row := range asgn.rows {
			if _, ok := connected[row.MonitorName]; ok {
				connectedRows = append(connectedRows, row)
			} else {
				skips = append(skips, SkipReason{
					MonitorName: row.MonitorName,
					ImageID:     asgn.imageID,
					Kind:        SkipMonitorDisconnected,
					Detail:      "monitor not in connected set",
				})
			}
		}
		if len(connectedRows) == 0 {
			continue
		}
		skipAll := func(kind SkipKind, detail string) {
			for _, row := range connectedRows {
				skips = append(skips, SkipReason{
					MonitorName: row.MonitorName,
					ImageID:     asgn.imageID,
					Kind:        kind,
					Detail:      detail,
				})
			}
		}

		// 2b. Look up the image.
		img, err := assignedImage(ctx, images, asgn)
		if err != nil {
			if !errors.Is(err, store.ErrNotFound) {
				return backend.Snapshot{}, nil, err
			}
			skipAll(SkipImageMissing, "image not found in store")
			continue
		}

		// 2c. Stat the image file.
		if _, statErr := os.Stat(img.Path); statErr != nil {
			skipAll(SkipImageMissing, "image file missing on disk")
			continue
		}

		// 2d. Check backend capability.
		if !backend.SupportsMedia(caps, img.MediaType) {
			skipAll(SkipKindUnsupported, "backend does not support content kind "+string(backend.KindForMedia(img.MediaType)))
			continue
		}

		// 2e. Handle ModeExtend.
		mons := make([]monitor.Monitor, 0, len(connectedRows))
		for _, row := range connectedRows {
			mons = append(mons, connected[row.MonitorName])
		}
		splitPaths, splitErr := splitForMode(img, monitor.MonitorMode(asgn.mode), mons, splitter)
		if splitErr != nil {
			skipAll(SkipSplitFailed, splitErr.Error())
			continue
		}

		// 2f. Build Content for each surviving row.
		for _, mon := range mons {
			content, contentErr := buildContent(img, mon, splitPaths, videoAudioDefault)
			if contentErr != nil {
				skips = append(skips, SkipReason{
					MonitorName: mon.Name,
					ImageID:     asgn.imageID,
					Kind:        SkipManifestUnreadable,
					Detail:      contentErr.Error(),
				})
				continue
			}

			// 2g. Append Output.
			snap.Outputs = append(snap.Outputs, backend.Output{
				Monitor: mon,
				Content: content,
			})
		}
	}

	return snap, skips, nil
}

func assignedImage(ctx context.Context, images store.ImageStore, asgn assignment) (*store.Image, error) {
	if asgn.imageID != 0 {
		return images.GetByID(ctx, asgn.imageID)
	}
	img, err := ImageFromFile(asgn.path)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", store.ErrNotFound, err)
	}
	return img, nil
}

// dedupeStatesByMonitor keeps one row per monitor name — the one with the newest
// SetAt, tie-broken by the later position in the input slice. Input order of the
// surviving rows is preserved so Snapshot output ordering stays deterministic.
func dedupeStatesByMonitor(states []store.MonitorState) []store.MonitorState {
	if len(states) < 2 {
		return states
	}
	bestIdx := make(map[string]int, len(states))
	for i, s := range states {
		prev, seen := bestIdx[s.MonitorName]
		if !seen || !states[i].SetAt.Before(states[prev].SetAt) {
			bestIdx[s.MonitorName] = i
		}
	}
	keep := make(map[int]struct{}, len(bestIdx))
	for _, i := range bestIdx {
		keep[i] = struct{}{}
	}
	out := make([]store.MonitorState, 0, len(keep))
	for i, s := range states {
		if _, ok := keep[i]; ok {
			out = append(out, s)
		}
	}
	return out
}

package wallpaper

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/events"
	"waypaper-engine/daemon/internal/image"
	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
)

// ErrContentKindUnsupported means the active backend cannot render the image's media type.
var ErrContentKindUnsupported = errors.New("wallpaper: backend does not support content kind")

// ApplyOpts holds all dependencies and parameters needed to set a wallpaper.
type ApplyOpts struct {
	Image             *store.Image
	Monitors          []monitor.Monitor
	Mode              monitor.MonitorMode
	Source            store.HistorySource
	Backend           backend.Backend
	Splitter          *image.Splitter
	History           store.HistoryStore
	MonState          store.MonitorStateStore
	Bus               events.Bus // nil = no event publish
	VideoAudioDefault bool       // user preference: play audio for video wallpapers
	HistoryLimit      int        // app.image_history_limit; <= 0 keeps everything
	SkipHistory       bool       // history navigation: don't log the replay
}

// Apply is the core wallpaper-setting flow used by both the wallpaper handler
// and the playlist manager.
//
// Flow: build prospective snapshot → backend.Apply → persist + history + SSE.
// On error: DB unchanged, SSE wallpaper_apply_failed.
func Apply(ctx context.Context, opts ApplyOpts) error {
	opts.Mode = monitor.NormalizeMode(opts.Mode, len(opts.Monitors))

	// Reject invalid requests before the gate so they never preempt an in-flight apply.
	kind := backend.KindForMedia(opts.Image.MediaType)
	if !backend.SupportsMedia(opts.Backend.Capabilities(), opts.Image.MediaType) {
		return fmt.Errorf("%w: kind=%s backend=%s", ErrContentKindUnsupported, kind, opts.Backend.Name())
	}
	if len(opts.Monitors) == 0 {
		return fmt.Errorf("no compatible outputs for the requested image and backend %s", opts.Backend.Name())
	}

	// The snapshot is built inside the gate: extend mode writes split crops to a per-image
	// directory, so two concurrent applies of the same image must not split at once.
	var backendErr error
	err := withApplyGate(ctx, opts.Backend.Name(), func(gateCtx context.Context) error {
		snap, err := buildApplySnapshot(opts)
		if err != nil {
			return err
		}
		backendErr = opts.Backend.Apply(gateCtx, snap)
		return backendErr
	})
	if err != nil {
		if backendErr != nil && !errors.Is(err, ErrSuperseded) {
			if opts.Bus != nil {
				opts.Bus.Publish(events.Event{
					Type: events.WallpaperApplyFailed,
					Data: map[string]any{
						"image_id": opts.Image.ID,
						"error":    backendErr.Error(),
						"backend":  opts.Backend.Name(),
					},
				})
			}
			return fmt.Errorf("backend apply: %w", backendErr)
		}
		return err
	}

	// Success: persist monitor_state, append history, fire SSE.
	now := time.Now()
	monNames := make([]string, len(opts.Monitors))
	for i, mon := range opts.Monitors {
		monNames[i] = mon.Name
	}

	entry := store.ImageHistoryEntry{
		ImageID:   opts.Image.ID,
		ImageName: opts.Image.Name,
		Monitors:  monNames,
		Mode:      string(opts.Mode),
		SetAt:     now,
		Source:    opts.Source,
		Backend:   opts.Backend.Name(),
	}

	if !opts.SkipHistory {
		if appended, err := opts.History.Append(ctx, entry); err != nil {
			slog.Warn("failed to record history", "error", err)
		} else if appended != nil && opts.HistoryLimit > 0 {
			if err := opts.History.DeleteUpTo(ctx, appended.ID-opts.HistoryLimit); err != nil {
				slog.Warn("failed to trim history", "error", err)
			}
		}
	}

	for _, mon := range opts.Monitors {
		if err := opts.MonState.Set(ctx, store.MonitorState{
			MonitorName: mon.Name,
			ImageID:     opts.Image.ID,
			ImageName:   opts.Image.Name,
			ImagePath:   opts.Image.Path,
			Mode:        string(opts.Mode),
			Backend:     opts.Backend.Name(),
			SetAt:       entry.SetAt,
		}); err != nil {
			slog.Warn("failed to persist monitor state", "monitor", mon.Name, "error", err)
		}
	}

	if opts.Bus != nil {
		data := map[string]any{
			"image_id":   opts.Image.ID,
			"media_type": sseWallpaperMediaType(opts.Image.MediaType),
			"path":       opts.Image.Path,
			"tags":       append([]string(nil), opts.Image.Tags...),
			"monitors":   monNames,
			"mode":       opts.Mode,
			"source":     opts.Source.Type,
			"backend":    opts.Backend.Name(),
		}
		if len(opts.Image.Colors) > 0 {
			data["colors"] = append([]string(nil), opts.Image.Colors...)
		}
		opts.Bus.Publish(events.Event{
			Type: events.WallpaperChanged,
			Data: data,
		})
	}

	return nil
}

// buildApplySnapshot builds the Snapshot for the Apply flow.
// The image is already resolved by the caller; no DB lookup or orphan detection needed.
func buildApplySnapshot(opts ApplyOpts) (backend.Snapshot, error) {
	img := opts.Image

	splitPaths, err := splitForMode(img, opts.Mode, opts.Monitors, opts.Splitter)
	if err != nil {
		return backend.Snapshot{}, fmt.Errorf("split image: %w", err)
	}

	var snap backend.Snapshot
	for _, mon := range opts.Monitors {
		content, err := buildContent(img, mon, splitPaths, opts.VideoAudioDefault)
		if err != nil {
			return backend.Snapshot{}, err
		}
		snap.Outputs = append(snap.Outputs, backend.Output{
			Monitor: mon,
			Content: content,
		})
	}

	return snap, nil
}

// sseWallpaperMediaType returns the SSE media_type string for wallpaper_changed events.
func sseWallpaperMediaType(mediaType string) string {
	switch mediaType {
	case "video":
		return "video"
	case "web":
		return "web"
	default:
		return "image"
	}
}

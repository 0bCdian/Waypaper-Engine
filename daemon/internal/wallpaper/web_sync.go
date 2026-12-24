package wallpaper

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"strings"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/store"
)

type webConfigPusher interface {
	PushWallpaperConfig(ctx context.Context, sourceTarget string, values json.RawMessage) error
	PushWebCapabilities(ctx context.Context, sourceTarget string, caps json.RawMessage) error
}

// SyncWebImageToRenderer writes the settings of a web wallpaper to its manifest file and
// pushes them to the active renderer. Failures are logged and do not stop the other steps.
func SyncWebImageToRenderer(ctx context.Context, registry *backend.Registry, img *store.Image) {
	if img == nil || !strings.EqualFold(strings.TrimSpace(img.MediaType), "web") || img.WebMeta == nil {
		return
	}
	// wal-qt finds the running wallpaper by comparing this string with the one it loaded.
	// Normalising it (filepath.Clean, EvalSymlinks) makes wal-qt silently drop the push.
	target := strings.TrimSpace(img.WebMeta.ManifestPath)
	if target == "" {
		return
	}

	if err := syncManifest(target, img); err != nil {
		slog.Warn("sync web wallpaper settings to manifest failed", "image_id", img.ID, "error", err)
	}

	if registry == nil {
		return
	}
	pusher, ok := registry.Active().(webConfigPusher)
	if !ok {
		return
	}
	if err := pusher.PushWallpaperConfig(ctx, target, MergedWallpaperConfigForImage(img)); err != nil {
		slog.Warn("push web wallpaper config to renderer failed", "image_id", img.ID, "error", err)
	}
	capabilities, err := json.Marshal(img.WebMeta.Capabilities)
	if err != nil {
		slog.Warn("marshal web capabilities for renderer push failed", "image_id", img.ID, "error", err)
		return
	}
	if err := pusher.PushWebCapabilities(ctx, target, capabilities); err != nil {
		slog.Warn("push web capabilities to renderer failed", "image_id", img.ID, "error", err)
	}
}

// syncManifest updates the capabilities and wallpaper_config_overrides keys of a
// waypaper.json and keeps the others. Unreadable overrides leave their key as it was.
func syncManifest(manifestPath string, img *store.Image) error {
	raw, err := os.ReadFile(manifestPath)
	if err != nil {
		return err
	}
	var root map[string]any
	if err := json.Unmarshal(raw, &root); err != nil {
		return err
	}
	if root == nil {
		root = make(map[string]any)
	}

	root["capabilities"] = img.WebMeta.Capabilities
	var overrides map[string]any
	if len(img.WallpaperConfigOverrides) > 0 {
		err = json.Unmarshal(img.WallpaperConfigOverrides, &overrides)
	}
	switch {
	case err != nil:
		slog.Warn("sync wallpaper_config_overrides to manifest failed", "image_id", img.ID, "error", err)
	case len(overrides) == 0:
		delete(root, "wallpaper_config_overrides")
	default:
		root["wallpaper_config_overrides"] = overrides
	}

	out, err := json.MarshalIndent(root, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(manifestPath, append(out, '\n'), 0o644)
}

// MergedWallpaperConfigForImage merges manifest wallpaper_config defaults with stored overrides.
func MergedWallpaperConfigForImage(img *store.Image) json.RawMessage {
	raw, err := mergeConfigValues(img.WebMeta.WallpaperConfig, img.WallpaperConfigOverrides)
	if err != nil {
		slog.Warn("wallpaper config merge failed", "error", err)
		return []byte("{}")
	}
	return raw
}

// mergeConfigValues builds the effective config map: each key from schema gets its "default",
// then keys present in overrides replace values (only for keys defined in schema).
func mergeConfigValues(schemaJSON, overridesJSON json.RawMessage) (json.RawMessage, error) {
	if len(schemaJSON) == 0 {
		return []byte("{}"), nil
	}
	var schema map[string]map[string]any
	if err := json.Unmarshal(schemaJSON, &schema); err != nil {
		return nil, fmt.Errorf("wallpaper_config: parse schema: %w", err)
	}
	out := make(map[string]any, len(schema))
	for id, prop := range schema {
		if def, ok := prop["default"]; ok {
			out[id] = def
		}
	}
	if len(overridesJSON) > 0 {
		var over map[string]any
		if err := json.Unmarshal(overridesJSON, &over); err != nil {
			return nil, fmt.Errorf("wallpaper_config_overrides: parse: %w", err)
		}
		for k, v := range over {
			if _, defined := schema[k]; defined {
				out[k] = v
			}
		}
	}
	return json.Marshal(out)
}

// MergeWebCapabilitiesJSON merges a partial JSON map (typically from PATCH) into current caps.
// Only boolean values for known capability keys are applied.
func MergeWebCapabilitiesJSON(cur store.WebCapabilities, patch map[string]any) store.WebCapabilities {
	raw, err := json.Marshal(cur)
	if err != nil {
		return cur
	}
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil {
		return cur
	}
	for k, v := range patch {
		if b, ok := v.(bool); ok {
			m[k] = b
		}
	}
	out, err := json.Marshal(m)
	if err != nil {
		return cur
	}
	var res store.WebCapabilities
	if err := json.Unmarshal(out, &res); err != nil {
		return cur
	}
	return res
}

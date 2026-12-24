package backend

import (
	"context"
	"fmt"
	"strings"
	"waypaper-engine/daemon/internal/config"
)

func EnsureBackendForMedia(ctx context.Context, reg Registry, cfg config.ConfigManager, mediaType string) error {
	mode := cfg.GetSelectionMode()
	targetName, err := PickBackend(reg, mode, mediaType, cfg.GetAutoPriorities())
	if err != nil {
		return err
	}

	active := reg.Active()
	if active != nil && active.Name() == targetName {
		return nil
	}

	_, err = SwitchActiveBackend(ctx, reg, targetName, cfg, SwitchOpts{
		PersistConfig: false,
	})
	return err
}

func PickBackend(reg Registry, mode string, mediaType string, priorities config.AutoPriorities) (string, error) {
	if mode != "auto" {
		active := reg.Active()
		if active == nil {
			return "", fmt.Errorf("no active backend")
		}
		return active.Name(), nil
	}

	category, prio := prioritiesForMedia(priorities, mediaType)
	if len(prio) == 0 {
		return "", fmt.Errorf("no priority list configured for media category %q", category)
	}

	for _, name := range prio {
		b, found := reg.Get(name)
		if !found {
			continue
		}
		if !b.IsAvailable() {
			continue
		}
		if SupportsMedia(b.Capabilities(), mediaType) {
			return name, nil
		}
	}

	return "", fmt.Errorf("no available backend supports %q media (tried: %s)", mediaType, strings.Join(prio, ", "))
}

func prioritiesForMedia(priorities config.AutoPriorities, mediaType string) (category string, names []string) {
	switch KindForMedia(mediaType) {
	case KindVideo:
		return "video", priorities.Video
	case KindWebWallpaper:
		return "web", priorities.Web
	default:
		return "image", priorities.Image
	}
}

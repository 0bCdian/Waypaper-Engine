package walqt

import (
	"encoding/json"
	"fmt"
	"strings"
	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/backend/walqt/walqtclient"
)

func contentKindString(c backend.Content) (string, error) {
	switch c.(type) {
	case backend.StaticImage, backend.GIF:
		return "image", nil
	case backend.Video:
		return "video", nil
	case backend.WebWallpaper:
		return "web", nil
	default:
		return "", fmt.Errorf("wal-qt: unsupported content type %T", c)
	}
}

func buildSnapshotLoadRequest(snap backend.Snapshot, cfg *Config) (walqtclient.LoadRequest, error) {
	if len(snap.Outputs) == 0 {
		return walqtclient.LoadRequest{}, fmt.Errorf("wal-qt: snapshot has no outputs")
	}

	rootKind, err := contentKindString(snap.Outputs[0].Content)
	if err != nil {
		return walqtclient.LoadRequest{}, err
	}

	targets := make([]walqtclient.WallpaperTarget, 0, len(snap.Outputs))
	for _, o := range snap.Outputs {
		name := strings.TrimSpace(o.Monitor.Name)
		if name == "" {
			return walqtclient.LoadRequest{}, fmt.Errorf("wal-qt: monitor has empty name")
		}
		path := strings.TrimSpace(o.Content.Path())
		if path == "" {
			return walqtclient.LoadRequest{}, fmt.Errorf("wal-qt: empty path for monitor %q", name)
		}
		kind, err := contentKindString(o.Content)
		if err != nil {
			return walqtclient.LoadRequest{}, err
		}
		targetKind := walqtclient.WallpaperTargetKind(kind)
		targets = append(targets, walqtclient.WallpaperTarget{
			Name:   name,
			Kind:   &targetKind,
			Target: path,
		})
	}

	bezier := parseBezierOr(cfg.TransitionBezier, defaultTransitionBezier)
	bezierValues := bezier[:]
	angle := float64(cfg.TransitionAngleDeg)
	originX, originY := float32(cfg.TransitionOriginXPct), float32(cfg.TransitionOriginYPct)
	waveAmplitude, waveFrequency := cfg.TransitionWaveAmplitudePercent, cfg.TransitionWaveFrequency
	kind := walqtclient.LoadRequestKind(rootKind)
	audioEnabled := false
	out := walqtclient.LoadRequest{
		Kind:         &kind,
		Targets:      &targets,
		AudioEnabled: &audioEnabled,
		TransitionParams: &walqtclient.LoadTransitionParams{
			Bezier:               &bezierValues,
			AngleDeg:             &angle,
			OriginXPercent:       &originX,
			OriginYPercent:       &originY,
			WaveAmplitudePercent: &waveAmplitude,
			WaveFrequency:        &waveFrequency,
		},
		Parallax: loadParallax(buildParallaxRequestBody(cfg)),
	}
	if cfg.Transition != "" {
		transition := walqtclient.LoadRequestTransition(cfg.Transition)
		out.Transition = &transition
	}
	if cfg.DurationMS > 0 {
		out.DurationMs = &cfg.DurationMS
	}

	switch content := snap.Outputs[0].Content.(type) {
	case backend.StaticImage, backend.GIF:
		if cfg.ImageFitMode != "" {
			out.ImageFitMode = &cfg.ImageFitMode
		}
		if cfg.ImageRendering != "" {
			out.ImageRendering = &cfg.ImageRendering
		}
	case backend.Video:
		audioEnabled = content.AudioEnabled
	case backend.WebWallpaper:
		if len(content.Config) > 0 {
			var values map[string]any
			if err := json.Unmarshal(content.Config, &values); err == nil {
				out.WallpaperConfigValues = &values
			}
		}
	}

	return out, nil
}

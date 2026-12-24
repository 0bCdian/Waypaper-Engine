package walqt

import (
	"math"
	"waypaper-engine/daemon/internal/backend/walqt/walqtclient"
)

var defaultParallaxEasing = [4]float32{0.215, 0.610, 0.355, 1.000}

func parallaxZoomFromPercent(pct int) float32 {
	if pct <= 0 {
		return 1.2 // match tauri default when unset
	}
	z := float32(pct) / 100.0
	if z < 1.0 {
		return 1.0
	}
	return z
}

func isFiniteFloat32(f float32) bool {
	x := float64(f)
	return !math.IsNaN(x) && !math.IsInf(x, 0)
}

func buildParallaxRequestBody(cfg *Config) walqtclient.ParallaxRequest {
	if cfg == nil {
		cfg = defaultConfig()
	}
	step := float64(cfg.ParallaxStepPct)
	if step <= 0 {
		step = 5
	}
	anim := cfg.ParallaxAnimMS
	if anim <= 0 {
		anim = 600
	}
	reset := cfg.ParallaxResetMS
	if reset <= 0 {
		reset = 400
	}
	zoom := float64(parallaxZoomFromPercent(cfg.ParallaxZoom))
	e := parseBezierOr(cfg.ParallaxEasing, defaultParallaxEasing)
	easing := []float64{float64(e[0]), float64(e[1]), float64(e[2]), float64(e[3])}
	return walqtclient.ParallaxRequest{
		Enabled:     &cfg.ParallaxEnabled,
		Zoom:        &zoom,
		StepPercent: &step,
		AnimationMs: &anim,
		Easing:      &easing,
		ResetMs:     &reset,
	}
}

// loadParallax narrows a parallax request to the shape POST /wallpaper/load takes.
func loadParallax(req walqtclient.ParallaxRequest) *walqtclient.LoadParallax {
	step := float32(*req.StepPercent)
	easing := make([]float32, len(*req.Easing))
	for i, v := range *req.Easing {
		easing[i] = float32(v)
	}
	return &walqtclient.LoadParallax{
		Enabled:     req.Enabled,
		Zoom:        req.Zoom,
		StepPercent: &step,
		AnimationMs: req.AnimationMs,
		Easing:      &easing,
		ResetMs:     req.ResetMs,
	}
}

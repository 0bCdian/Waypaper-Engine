package walqt

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestParallaxZoomFromPercent(t *testing.T) {
	assert.InDelta(t, 1.2, parallaxZoomFromPercent(120), 1e-5)
	assert.InDelta(t, 1.0, parallaxZoomFromPercent(100), 1e-5)
	assert.InDelta(t, 1.5, parallaxZoomFromPercent(150), 1e-5)
	assert.InDelta(t, 1.0, parallaxZoomFromPercent(50), 1e-5) // below 100% clamps to 1.0
	assert.InDelta(t, 1.2, parallaxZoomFromPercent(0), 1e-5)
	assert.InDelta(t, 1.2, parallaxZoomFromPercent(-5), 1e-5)
}

func TestParseBezierOr(t *testing.T) {
	got := parseBezierOr("0.1, 0.2 ,0.3,1", defaultParallaxEasing)
	assert.Equal(t, [4]float32{0.1, 0.2, 0.3, 1}, got)

	got = parseBezierOr("", defaultParallaxEasing)
	assert.Equal(t, defaultParallaxEasing, got)

	got = parseBezierOr("not,numbers", defaultParallaxEasing)
	assert.Equal(t, defaultParallaxEasing, got)

	got = parseBezierOr("1,2,3", defaultParallaxEasing)
	assert.Equal(t, defaultParallaxEasing, got)
}

func TestBuildParallaxRequestBody_StepAndAnimFallbacks(t *testing.T) {
	body := buildParallaxRequestBody(&Config{ParallaxZoom: 100})
	assert.InDelta(t, 5, *body.StepPercent, 1e-5)
	assert.Equal(t, 600, *body.AnimationMs)
	assert.Equal(t, 400, *body.ResetMs)
}

package walqt

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestParallaxDriverSignature(t *testing.T) {
	tests := map[string]struct {
		change  func(*Config)
		restart bool
	}{
		"nothing":            {func(*Config) {}, false},
		"enabled":            {func(c *Config) { c.ParallaxEnabled = false }, true},
		"driver":             {func(c *Config) { c.ParallaxCompositorDriver = "sway" }, true},
		"driver letter case": {func(c *Config) { c.ParallaxCompositorDriver = "Hyprland" }, false},
		"workspace chunk":    {func(c *Config) { c.ParallaxWorkspaceChunkSize++ }, true},
		"zoom":               {func(c *Config) { c.ParallaxZoom = 175 }, false},
		"step":               {func(c *Config) { c.ParallaxStepPct = 12 }, false},
		"animation":          {func(c *Config) { c.ParallaxAnimMS = 1234 }, false},
		"reset":              {func(c *Config) { c.ParallaxResetMS = 999 }, false},
		"easing":             {func(c *Config) { c.ParallaxEasing = "0.1,0.2,0.3,0.4" }, false},
		"direction":          {func(c *Config) { c.ParallaxDirection = "vertical" }, false},
	}
	for name, tt := range tests {
		t.Run(name, func(t *testing.T) {
			before := *defaultConfig()
			before.ParallaxEnabled = true
			before.ParallaxCompositorDriver = "hyprland"
			after := before
			tt.change(&after)

			restarts := parallaxDriverSignatureFromConfig(&before) != parallaxDriverSignatureFromConfig(&after)

			assert.Equal(t, tt.restart, restarts)
		})
	}
}

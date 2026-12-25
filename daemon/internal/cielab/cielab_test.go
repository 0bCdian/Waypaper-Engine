package cielab

import (
	"math"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestWithinDeltaE_nearRed(t *testing.T) {
	assert.True(t, WithinDeltaE("#ff0000", 50, []string{"#fe0101"}))
	assert.False(t, WithinDeltaE("#ff0000", 0.001, []string{"#00ff00"}))
}

func TestHexToRGB_threeDigit(t *testing.T) {
	r, g, b, ok := hexToRGB("#f0a")
	require.True(t, ok)
	assert.Equal(t, uint8(255), r)
	assert.Equal(t, uint8(0), g)
	assert.Equal(t, uint8(170), b)
}

func TestWithinDeltaE_nanMax(t *testing.T) {
	assert.False(t, WithinDeltaE("#fff", math.NaN(), []string{"#ffffff"}))
}

func TestToRGB_Roundtrip(t *testing.T) {
	for _, c := range [][3]uint8{{255, 0, 0}, {0, 255, 0}, {0, 0, 255}, {128, 128, 128}, {200, 100, 50}} {
		r, g, b := ToRGB(FromRGB(c[0], c[1], c[2]))
		assert.InDelta(t, float64(c[0]), float64(r), 2, "red channel for %v", c)
		assert.InDelta(t, float64(c[1]), float64(g), 2, "green channel for %v", c)
		assert.InDelta(t, float64(c[2]), float64(b), 2, "blue channel for %v", c)
	}
}

func TestMinDeltaEBetweenPalettes(t *testing.T) {
	nearest, ok := MinDeltaEBetweenPalettes([]string{"#ff0000"}, []string{"#00ff00", "bogus", "#ff0000"})
	require.True(t, ok)
	assert.InDelta(t, 0, nearest, 1e-6)

	far, ok := MinDeltaEBetweenPalettes([]string{"#ff0000"}, []string{"#00ff00"})
	require.True(t, ok)
	assert.Greater(t, far, 50.0)

	_, ok = MinDeltaEBetweenPalettes([]string{"bogus"}, []string{"#ffffff"})
	assert.False(t, ok)
}

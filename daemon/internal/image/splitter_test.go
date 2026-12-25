package image

import (
	"testing"

	"github.com/stretchr/testify/assert"

	"waypaper-engine/daemon/internal/monitor"
)

func TestComputeBoundingBox(t *testing.T) {
	mons := []logicalMonitor{
		{Name: "A", LogicalWidth: 1920, LogicalHeight: 1080, X: 0, Y: 0},
		{Name: "B", LogicalWidth: 2560, LogicalHeight: 1440, X: 1920, Y: 0},
	}

	bbox := computeBoundingBox(mons)
	assert.Equal(t, 0, bbox.X)
	assert.Equal(t, 0, bbox.Y)
	assert.Equal(t, 4480, bbox.Width)
	assert.Equal(t, 1440, bbox.Height)
}

func TestToLogical(t *testing.T) {
	for scale, want := range map[float64]int{0: 3840, 1: 3840, 2: 1920} {
		got := toLogical(monitor.Monitor{Name: "DP-1", Width: 3840, Height: 2160, X: 10, Y: 20, Scale: scale})

		assert.Equal(t, logicalMonitor{Name: "DP-1", LogicalWidth: want, LogicalHeight: want * 9 / 16, X: 10, Y: 20}, got)
	}
}

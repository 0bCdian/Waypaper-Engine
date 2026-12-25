package image

import (
	"math"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/cielab"
)

func TestLabDistance_Identical(t *testing.T) {
	lab := cielab.FromRGB(100, 150, 200)
	assert.Equal(t, 0.0, labDistance(lab, lab))
}

func TestLabDistance_Different(t *testing.T) {
	black := cielab.FromRGB(0, 0, 0)
	white := cielab.FromRGB(255, 255, 255)
	d := labDistance(black, white)
	assert.Greater(t, d, 0.0)
}

func TestKmeansLab_ClusterCount(t *testing.T) {
	points := make([]cielab.Lab, 100)
	for i := range points {
		points[i] = cielab.Lab{
			L: float64(i),
			A: math.Sin(float64(i)) * 50,
			B: math.Cos(float64(i)) * 50,
		}
	}

	centroids := kmeansLab(points, 3, 20, 1.0)
	require.Len(t, centroids, 3)
}

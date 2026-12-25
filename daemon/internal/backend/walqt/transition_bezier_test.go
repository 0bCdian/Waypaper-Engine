package walqt

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestParseTransitionBezierOrDefault(t *testing.T) {
	got := parseBezierOr("0.1, 0.2 ,0.3,1", defaultTransitionBezier)
	assert.Equal(t, [4]float32{0.1, 0.2, 0.3, 1}, got)

	got = parseBezierOr("", defaultTransitionBezier)
	assert.Equal(t, defaultTransitionBezier, got)

	got = parseBezierOr("not,numbers", defaultTransitionBezier)
	assert.Equal(t, defaultTransitionBezier, got)

	got = parseBezierOr("1,2,3", defaultTransitionBezier)
	assert.Equal(t, defaultTransitionBezier, got)
}

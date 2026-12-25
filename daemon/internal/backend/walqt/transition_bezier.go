package walqt

import "waypaper-engine/daemon/internal/backend"

var defaultTransitionBezier = [4]float32{0.54, 0, 0.34, 0.99}

func parseBezierOr(s string, fallback [4]float32) [4]float32 {
	numbers, err := backend.ParseNumbers(s, 4)
	if err != nil {
		return fallback
	}
	return [4]float32(numbers)
}

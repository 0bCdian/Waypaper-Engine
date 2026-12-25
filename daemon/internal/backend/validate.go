package backend

import (
	"encoding/json"
	"fmt"
	"math"
	"slices"
	"strconv"
	"strings"
)

// ParseConfig decodes a backend's settings. Settings missing from raw stay empty,
// which the checks below accept.
func ParseConfig[T any](raw json.RawMessage) (T, error) {
	var cfg T
	err := json.Unmarshal(raw, &cfg)
	return cfg, err
}

func CheckOneOf[T ~string](key string, value T, allowed ...T) error {
	if value == "" || slices.Contains(allowed, value) {
		return nil
	}
	names := make([]string, len(allowed))
	for i, a := range allowed {
		names[i] = string(a)
	}
	return fmt.Errorf("%s must be one of %s, not %q", key, strings.Join(names, ", "), value)
}

func CheckRange[T int | float64](key string, value, low, high T) error {
	if value < low || value > high {
		return fmt.Errorf("%s must be between %v and %v, not %v", key, low, high, value)
	}
	return nil
}

func CheckNumbers(key, value string, count int) error {
	if value == "" {
		return nil
	}
	if _, err := ParseNumbers(value, count); err != nil {
		return fmt.Errorf("%s: %w", key, err)
	}
	return nil
}

// ParseNumbers reads a comma-separated list of exactly count finite numbers.
func ParseNumbers(value string, count int) ([]float32, error) {
	parts := strings.Split(value, ",")
	if len(parts) != count {
		return nil, fmt.Errorf("want %d comma-separated numbers, not %q", count, value)
	}
	numbers := make([]float32, count)
	for i, part := range parts {
		n, err := strconv.ParseFloat(strings.TrimSpace(part), 32)
		if err != nil || math.IsNaN(n) || math.IsInf(n, 0) {
			return nil, fmt.Errorf("want %d comma-separated numbers, not %q", count, value)
		}
		numbers[i] = float32(n)
	}
	return numbers, nil
}

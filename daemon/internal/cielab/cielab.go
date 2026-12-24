// Package cielab provides CIELAB conversions and CIE76 ΔE for sRGB hex strings.
package cielab

import (
	"math"
	"strconv"
	"strings"
)

// Lab is a point in CIELAB space (D65 illuminant, same as image palette extraction).
type Lab struct {
	L, A, B float64
}

// FromHex parses #rgb or #rrggbb (case-insensitive) into Lab. ok is false if invalid.
func FromHex(hex string) (Lab, bool) {
	r, g, b, ok := hexToRGB(hex)
	if !ok {
		return Lab{}, false
	}
	return FromRGB(r, g, b), true
}

// FromRGB converts an sRGB color into Lab.
func FromRGB(r, g, b uint8) Lab {
	return xyzToLab(rgbToXYZ(r, g, b))
}

// ToRGB converts Lab back into sRGB, clamping out-of-gamut values.
func ToRGB(lab Lab) (r, g, b uint8) {
	return xyzToRGB(labToXYZ(lab))
}

// DeltaE76 returns Euclidean distance in Lab (CIE76).
func DeltaE76(a, b Lab) float64 {
	dl := a.L - b.L
	da := a.A - b.A
	db := a.B - b.B
	return math.Sqrt(dl*dl + da*da + db*db)
}

// MinDeltaEBetweenPalettes returns the smallest CIE76 ΔE between any parseable swatch in a
// and any parseable swatch in b. ok is false when no valid pair exists.
func MinDeltaEBetweenPalettes(a, b []string) (minDE float64, ok bool) {
	best := math.MaxFloat64
	found := false
	for _, ha := range a {
		la, okA := FromHex(ha)
		if !okA {
			continue
		}
		for _, hb := range b {
			lb, okB := FromHex(hb)
			if !okB {
				continue
			}
			found = true
			d := DeltaE76(la, lb)
			if d < best {
				best = d
			}
		}
	}
	if !found {
		return 0, false
	}
	return best, true
}

// WithinDeltaE reports whether some swatch is within maxDeltaE (inclusive) of targetHex.
func WithinDeltaE(targetHex string, maxDeltaE float64, swatches []string) bool {
	if maxDeltaE < 0 || math.IsNaN(maxDeltaE) {
		return false
	}
	d, ok := MinDeltaEBetweenPalettes([]string{targetHex}, swatches)
	if !ok {
		return false
	}
	return d <= maxDeltaE+1e-9
}

func hexToRGB(hex string) (r, g, b uint8, ok bool) {
	s := strings.TrimSpace(strings.ToLower(hex))
	if s == "" {
		return 0, 0, 0, false
	}
	if !strings.HasPrefix(s, "#") {
		s = "#" + s
	}
	switch len(s) {
	case 4:
		rv, err1 := strconv.ParseUint(s[1:2], 16, 4)
		gv, err2 := strconv.ParseUint(s[2:3], 16, 4)
		bv, err3 := strconv.ParseUint(s[3:4], 16, 4)
		if err1 != nil || err2 != nil || err3 != nil {
			return 0, 0, 0, false
		}
		return uint8(rv * 17), uint8(gv * 17), uint8(bv * 17), true
	case 7:
		rv, err1 := strconv.ParseUint(s[1:3], 16, 8)
		gv, err2 := strconv.ParseUint(s[3:5], 16, 8)
		bv, err3 := strconv.ParseUint(s[5:7], 16, 8)
		if err1 != nil || err2 != nil || err3 != nil {
			return 0, 0, 0, false
		}
		return uint8(rv), uint8(gv), uint8(bv), true
	default:
		return 0, 0, 0, false
	}
}

func rgbToXYZ(r8, g8, b8 uint8) (float64, float64, float64) {
	r := linearize(float64(r8) / 255.0)
	g := linearize(float64(g8) / 255.0)
	b := linearize(float64(b8) / 255.0)

	x := r*0.4124564 + g*0.3575761 + b*0.1804375
	y := r*0.2126729 + g*0.7151522 + b*0.0721750
	z := r*0.0193339 + g*0.1191920 + b*0.9503041
	return x, y, z
}

const (
	xn = 0.950470
	yn = 1.0
	zn = 1.088830
)

func xyzToLab(x, y, z float64) Lab {
	fx := labF(x / xn)
	fy := labF(y / yn)
	fz := labF(z / zn)

	return Lab{
		L: 116.0*fy - 16.0,
		A: 500.0 * (fx - fy),
		B: 200.0 * (fy - fz),
	}
}

func linearize(v float64) float64 {
	if v <= 0.04045 {
		return v / 12.92
	}
	return math.Pow((v+0.055)/1.055, 2.4)
}

func labF(t float64) float64 {
	const delta = 6.0 / 29.0
	if t > delta*delta*delta {
		return math.Cbrt(t)
	}
	return t/(3*delta*delta) + 4.0/29.0
}

func labToXYZ(lab Lab) (float64, float64, float64) {
	fy := (lab.L + 16.0) / 116.0
	fx := lab.A/500.0 + fy
	fz := fy - lab.B/200.0

	x := xn * labFInv(fx)
	y := yn * labFInv(fy)
	z := zn * labFInv(fz)
	return x, y, z
}

func xyzToRGB(x, y, z float64) (uint8, uint8, uint8) {
	r := x*3.2404542 + y*-1.5371385 + z*-0.4985314
	g := x*-0.9692660 + y*1.8760108 + z*0.0415560
	b := x*0.0556434 + y*-0.2040259 + z*1.0572252

	return gammaCorrect(r), gammaCorrect(g), gammaCorrect(b)
}

func gammaCorrect(v float64) uint8 {
	if v <= 0.0031308 {
		v = 12.92 * v
	} else {
		v = 1.055*math.Pow(v, 1.0/2.4) - 0.055
	}
	c := int(math.Round(v * 255))
	if c < 0 {
		c = 0
	}
	if c > 255 {
		c = 255
	}
	return uint8(c)
}

func labFInv(t float64) float64 {
	const delta = 6.0 / 29.0
	if t > delta {
		return t * t * t
	}
	return 3 * delta * delta * (t - 4.0/29.0)
}

package image

import (
	"fmt"
	"image"
	"math"
	"math/rand"
	"sort"

	"golang.org/x/image/draw"

	"waypaper-engine/daemon/internal/cielab"
)

const (
	defaultNumColors = 5
	sampleSize       = 64
	maxIterations    = 20
	convergenceEps   = 1.0
)

// ExtractPalette extracts the dominant colors from an image file using k-means
// clustering in CIELAB color space. Returns hex color strings (e.g. "#ab12cd").
func ExtractPalette(imagePath string, numColors int) ([]string, error) {
	if numColors <= 0 {
		numColors = defaultNumColors
	}

	src, err := openImage(imagePath)
	if err != nil {
		return nil, fmt.Errorf("palette: %w", err)
	}

	sampled := downsample(src, sampleSize)
	pixels := extractPixels(sampled)
	return paletteHexFromPixels(pixels, numColors)
}

// paletteHexFromPixels runs k-means in LAB on RGB samples (shared by still images and pooled video frames).
func paletteHexFromPixels(pixels []rgbPixel, numColors int) ([]string, error) {
	if numColors <= 0 {
		numColors = defaultNumColors
	}
	if len(pixels) == 0 {
		return nil, fmt.Errorf("palette: no pixels extracted")
	}

	labs := make([]cielab.Lab, len(pixels))
	for i, p := range pixels {
		labs[i] = cielab.FromRGB(p.r, p.g, p.b)
	}

	centroids := kmeansLab(labs, numColors, maxIterations, convergenceEps)

	type centroidWithCount struct {
		lab   cielab.Lab
		count int
	}
	counts := make([]centroidWithCount, len(centroids))
	for i, c := range centroids {
		counts[i] = centroidWithCount{lab: c, count: 0}
	}
	for _, l := range labs {
		nearest := 0
		bestDist := math.MaxFloat64
		for ci, c := range centroids {
			d := labDistance(l, c)
			if d < bestDist {
				bestDist = d
				nearest = ci
			}
		}
		counts[nearest].count++
	}
	sort.Slice(counts, func(i, j int) bool {
		return counts[i].count > counts[j].count
	})

	hexColors := make([]string, len(counts))
	for i, cc := range counts {
		r, g, b := cielab.ToRGB(cc.lab)
		hexColors[i] = fmt.Sprintf("#%02x%02x%02x", r, g, b)
	}

	return hexColors, nil
}

// decodeVideoFramePixelsForPalette decodes a frame PNG/JPEG and scales so the longest edge is at most maxEdge
// (same convention as downsample). Keeps native resolution when already smaller than maxEdge.
func decodeVideoFramePixelsForPalette(imagePath string, maxEdge int) ([]rgbPixel, error) {
	if maxEdge > 0 && maxEdge < sampleSize {
		maxEdge = sampleSize
	}
	src, err := openImage(imagePath)
	if err != nil {
		return nil, err
	}
	var sampled image.Image
	if maxEdge <= 0 {
		sampled = src
	} else {
		sampled = downsample(src, maxEdge)
	}
	return extractPixels(sampled), nil
}

func downsample(src image.Image, size int) image.Image {
	bounds := src.Bounds()
	w, h := bounds.Dx(), bounds.Dy()
	if w <= size && h <= size {
		return src
	}

	newW, newH := size, size
	if w > h {
		newH = int(float64(h) / float64(w) * float64(size))
		if newH < 1 {
			newH = 1
		}
	} else {
		newW = int(float64(w) / float64(h) * float64(size))
		if newW < 1 {
			newW = 1
		}
	}

	dst := image.NewRGBA(image.Rect(0, 0, newW, newH))
	draw.BiLinear.Scale(dst, dst.Bounds(), src, bounds, draw.Over, nil)
	return dst
}

type rgbPixel struct {
	r, g, b uint8
}

func extractPixels(img image.Image) []rgbPixel {
	bounds := img.Bounds()
	pixels := make([]rgbPixel, 0, bounds.Dx()*bounds.Dy())

	for y := bounds.Min.Y; y < bounds.Max.Y; y++ {
		for x := bounds.Min.X; x < bounds.Max.X; x++ {
			r, g, b, a := img.At(x, y).RGBA()
			if a < 128<<8 {
				continue
			}
			pixels = append(pixels, rgbPixel{
				r: uint8(r >> 8),
				g: uint8(g >> 8),
				b: uint8(b >> 8),
			})
		}
	}
	return pixels
}

func labDistance(a, b cielab.Lab) float64 {
	dl := a.L - b.L
	da := a.A - b.A
	db := a.B - b.B
	return dl*dl + da*da + db*db
}

// --- k-means clustering ---

func kmeansLab(points []cielab.Lab, k, maxIter int, eps float64) []cielab.Lab {
	if k > len(points) {
		k = len(points)
	}

	centroids := make([]cielab.Lab, k)
	perm := rand.Perm(len(points))
	for i := 0; i < k; i++ {
		centroids[i] = points[perm[i]]
	}

	assignments := make([]int, len(points))

	for iter := 0; iter < maxIter; iter++ {
		for i, p := range points {
			nearest := 0
			bestDist := math.MaxFloat64
			for ci, c := range centroids {
				d := labDistance(p, c)
				if d < bestDist {
					bestDist = d
					nearest = ci
				}
			}
			assignments[i] = nearest
		}

		newCentroids := make([]cielab.Lab, k)
		counts := make([]int, k)

		for i, p := range points {
			ci := assignments[i]
			newCentroids[ci].L += p.L
			newCentroids[ci].A += p.A
			newCentroids[ci].B += p.B
			counts[ci]++
		}

		maxShift := 0.0
		for ci := range newCentroids {
			if counts[ci] > 0 {
				n := float64(counts[ci])
				newCentroids[ci].L /= n
				newCentroids[ci].A /= n
				newCentroids[ci].B /= n
			} else {
				newCentroids[ci] = centroids[ci]
			}
			shift := labDistance(centroids[ci], newCentroids[ci])
			if shift > maxShift {
				maxShift = shift
			}
		}

		centroids = newCentroids
		if maxShift < eps {
			break
		}
	}

	return centroids
}

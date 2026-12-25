package image

import (
	"context"
	"fmt"
	"math"
	"sync"

	"golang.org/x/sync/errgroup"
)

const (
	// videoPaletteFrameCount — evenly spaced timestamps; each frame is decoded at high resolution (see videoPaletteLongEdgeCap).
	videoPaletteFrameCount = 12
	// maxVideoPalettePixels caps pooled RGB samples before LAB k-means (after stacking hi-res frames).
	maxVideoPalettePixels   = 40000
	videoPaletteParallelism = 6
)

func videoPaletteLongEdgeCap(width, height int) int {
	long := width
	if height > long {
		long = height
	}
	if long <= 0 {
		return sampleSize
	}
	const hardCap = 2160 // avoid decoding full 4K+ into RAM when probing modest caps still yields huge buffers
	if long > hardCap {
		return hardCap
	}
	return long
}

func clampVideoSeekSeconds(seek, duration float64) float64 {
	if seek < 0 {
		return 0
	}
	if duration > 0 {
		const eps = 0.001
		if seek >= duration {
			return math.Max(0, duration-eps)
		}
	}
	return seek
}

func videoPaletteSeekTimes(duration float64, n int) []float64 {
	if n < 1 {
		n = 1
	}
	if duration <= 0 {
		return []float64{0}
	}
	if n == 1 {
		return []float64{clampVideoSeekSeconds(0, duration)}
	}
	out := make([]float64, n)
	for i := 0; i < n; i++ {
		t := float64(i) / float64(n-1) * duration
		out[i] = clampVideoSeekSeconds(t, duration)
	}
	return out
}

func subsamplePixelsForVideoPalette(pixels []rgbPixel) []rgbPixel {
	if len(pixels) <= maxVideoPalettePixels {
		return pixels
	}
	step := len(pixels) / maxVideoPalettePixels
	if step < 1 {
		step = 1
	}
	out := make([]rgbPixel, 0, maxVideoPalettePixels)
	for i := 0; i < len(pixels); i += step {
		out = append(out, pixels[i])
		if len(out) >= maxVideoPalettePixels {
			break
		}
	}
	return out
}

// extractVideoPaletteColors pools hi-res samples from several timestamps, subsamples, then one k-means in LAB.
func extractVideoPaletteColors(ctx context.Context, videoPath string, duration float64, videoW, videoH int) ([]string, error) {
	if resolveTool("ffmpeg") == "" {
		return nil, fmt.Errorf("ffmpeg not available")
	}
	maxEdge := videoPaletteLongEdgeCap(videoW, videoH)
	seeks := videoPaletteSeekTimes(duration, videoPaletteFrameCount)

	var mu sync.Mutex
	var pooled []rgbPixel
	g, gctx := errgroup.WithContext(ctx)
	g.SetLimit(videoPaletteParallelism)

	for _, t := range seeks {
		t := t
		g.Go(func() error {
			framePath, cleanup, err := extractFrame(gctx, videoPath, fmt.Sprintf("%.6f", t))
			if err != nil {
				return nil
			}
			defer func() {
				if cleanup != nil {
					cleanup()
				}
			}()
			px, err := decodeVideoFramePixelsForPalette(framePath, maxEdge)
			if err != nil || len(px) == 0 {
				return nil
			}
			mu.Lock()
			pooled = append(pooled, px...)
			mu.Unlock()
			return nil
		})
	}

	if err := g.Wait(); err != nil {
		return nil, err
	}
	if len(pooled) == 0 {
		return nil, fmt.Errorf("palette: no pixels from video frames")
	}
	pooled = subsamplePixelsForVideoPalette(pooled)
	return paletteHexFromPixels(pooled, defaultNumColors)
}

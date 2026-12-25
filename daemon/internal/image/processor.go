package image

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"golang.org/x/sync/errgroup"

	_ "golang.org/x/image/webp"

	"waypaper-engine/daemon/internal/events"
	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/system"
)

// supportedExtensions lists file extensions the processor accepts.
var supportedExtensions = map[string]string{
	".jpg":  "jpg",
	".jpeg": "jpg",
	".png":  "png",
	".gif":  "gif",
	".webp": "webp",
	".bmp":  "bmp",
	".tiff": "tiff",
	".tif":  "tiff",
	".mp4":  "mp4",
	".webm": "webm",
	".mkv":  "mkv",
	".avi":  "avi",
	".mov":  "mov",
}

// Processor handles importing images into the gallery: validation, copying,
// metadata extraction, thumbnail generation, and SSE event publishing.
type Processor struct {
	imageStore  store.ImageStore
	bus         events.Bus
	imagesDir   string
	thumbnailer *Thumbnailer

	mu            sync.Mutex
	activeBatches map[string]context.CancelFunc

	importFileMu sync.Mutex // importing the same file twice at once would add it twice
}

// NewProcessor creates a new image Processor.
func NewProcessor(
	imageStore store.ImageStore,
	bus events.Bus,
	imagesDir string,
	thumbnailsDir string,
) *Processor {
	return &Processor{
		imageStore:    imageStore,
		bus:           bus,
		imagesDir:     imagesDir,
		thumbnailer:   NewThumbnailer(thumbnailsDir),
		activeBatches: make(map[string]context.CancelFunc),
	}
}

// BackfillMissingVideoBrowserPreviews walks existing video rows with no preview_path,
// ffprobes each file, and transcodes to H.264 when the codec is not reliably playable
// in Chromium (e.g. HEVC). Idempotent: skips rows that already have preview_path set.
func (p *Processor) BackfillMissingVideoBrowserPreviews(ctx context.Context) {
	if resolveTool("ffmpeg") == "" {
		slog.Warn("video preview backfill skipped: ffmpeg not found (PATH and standard locations)")
		return
	}
	wrotePreview := false
	defer func() {
		if !wrotePreview {
			return
		}
		p.bus.Publish(events.NewGalleryChanged("images"))
	}()

	page := 1
	for {
		if ctx.Err() != nil {
			return
		}
		res, err := p.imageStore.GetAll(ctx, store.ImageQueryOpts{
			Page:      page,
			PerPage:   200,
			MediaType: "video",
			SortBy:    "imported_at",
			SortOrder: "asc",
		})
		if err != nil {
			slog.Warn("video preview backfill: list failed", "error", err)
			return
		}
		if len(res.Data) == 0 {
			return
		}
		for _, img := range res.Data {
			if img.PreviewPath != "" {
				continue
			}
			if _, err := os.Stat(img.Path); err != nil {
				continue
			}
			meta, err := probeVideo(img.Path)
			if err != nil {
				slog.Debug("video preview backfill: probe failed", "image_id", img.ID, "error", err)
				continue
			}
			if strings.TrimSpace(meta.CodecName) == "" {
				slog.Debug("video preview backfill: empty codec_name, skipping", "image_id", img.ID)
				continue
			}
			if !meta.NeedsBrowserPreview {
				continue
			}
			ppath, err := p.thumbnailer.WriteBrowserVideoPreview(img.Path, img.ID)
			if err != nil {
				slog.Warn("video preview backfill: transcode failed", "image_id", img.ID, "codec", meta.CodecName, "error", err)
				continue
			}
			if _, err := p.imageStore.Update(ctx, img.ID, map[string]any{"preview_path": ppath}); err != nil {
				slog.Warn("video preview backfill: persist failed", "image_id", img.ID, "error", err)
				continue
			}
			wrotePreview = true
			slog.Info("video preview backfill: wrote H.264 browser proxy", "image_id", img.ID, "codec", meta.CodecName)
		}
		if res.Pagination.TotalPages == 0 || page >= res.Pagination.TotalPages {
			return
		}
		page++
	}
}

// EnsureBrowserVideoPreview writes an H.264 browser proxy when preview_path is empty
// and ffprobe reports Chromium needs it, or when force is true (e.g. after <video> decode error).
func (p *Processor) EnsureBrowserVideoPreview(ctx context.Context, id int, force bool) (*store.Image, error) {
	img, err := p.imageStore.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if img.MediaType != "video" {
		return nil, fmt.Errorf("not a video")
	}
	if strings.TrimSpace(img.PreviewPath) != "" {
		return img, nil
	}
	if _, err := os.Stat(img.Path); err != nil {
		return nil, fmt.Errorf("source file missing: %w", err)
	}
	if resolveTool("ffmpeg") == "" {
		return nil, fmt.Errorf("ffmpeg not available")
	}
	meta, err := probeVideo(img.Path)
	if err != nil {
		return nil, fmt.Errorf("probe: %w", err)
	}
	if !force && !meta.NeedsBrowserPreview {
		return nil, fmt.Errorf("browser preview not required")
	}
	ppath, err := p.thumbnailer.WriteBrowserVideoPreview(img.Path, img.ID)
	if err != nil {
		return nil, err
	}
	updated, err := p.imageStore.Update(ctx, img.ID, map[string]any{"preview_path": ppath})
	if err != nil {
		return nil, err
	}
	p.bus.Publish(events.NewGalleryChanged("images"))
	return updated, nil
}

// CancelBatch cancels a running batch import. Returns true if the batch was
// found and cancelled, false if the batch ID was not active.
func (p *Processor) CancelBatch(batchID string) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	cancel, ok := p.activeBatches[batchID]
	if !ok {
		return false
	}
	cancel()
	return true
}

// ProcessBatchWithFolder imports a batch of images asynchronously, assigning them
// to the given folder. Returns the batch ID.
func (p *Processor) ProcessBatchWithFolder(ctx context.Context, paths []string, folderID *int) string {
	batchID := fmt.Sprintf("%d", time.Now().UnixNano())
	ctx, cancel := context.WithCancel(ctx)

	p.mu.Lock()
	p.activeBatches[batchID] = cancel
	p.mu.Unlock()

	go func() {
		defer func() {
			p.mu.Lock()
			delete(p.activeBatches, batchID)
			p.mu.Unlock()
			cancel()
		}()
		if _, err := p.processBatchSync(ctx, paths, batchID, folderID); err != nil && ctx.Err() == nil {
			slog.Error("image import failed", "batch_id", batchID, "error", err)
		}
	}()
	return batchID
}

// preProcessResult holds the metadata extracted during phase 1 (parallel pre-processing).
type preProcessResult struct {
	sourcePath string
	destPath   string
	name       string
	ext        string
	format     string
	mediaType  string
	width      int
	height     int
	fileSize   int64
	checksum   string
	colors     []string
	duration   float64

	needsBrowserPreview bool
	codec               string
	err                 error
}

func (p *Processor) processBatchSync(ctx context.Context, paths []string, batchID string, folderID *int) ([]store.Image, error) {
	startTime := time.Now()
	total := len(paths)

	p.bus.Publish(events.Event{
		Type: events.ProcessingStarted,
		Data: map[string]any{
			"batch_id": batchID,
			"total":    total,
		},
	})

	if err := os.MkdirAll(p.imagesDir, 0o755); err != nil {
		_ = p.emitTerminal(ctx, batchID, total, 0, total, startTime)
		return nil, fmt.Errorf("processor: create images dir: %w", err)
	}

	results := make([]preProcessResult, 0, total)
	preErrors := make(map[int]string) // index -> error message

	for i, path := range paths {
		ext := strings.ToLower(filepath.Ext(path))
		format, ok := supportedExtensions[ext]
		if !ok {
			preErrors[i] = fmt.Sprintf("unsupported file format: %s", ext)
			continue
		}
		name := filepath.Base(path)
		results = append(results, preProcessResult{
			sourcePath: path,
			name:       name,
			ext:        ext,
			format:     format,
		})
	}

	publishError := func(path, message string, current int) {
		slog.Warn("failed to import image", "path", path, "error", message)
		p.bus.Publish(events.Event{
			Type: events.ImageError,
			Data: map[string]any{
				"batch_id":   batchID,
				"path":       path,
				"error":      message,
				"current":    current,
				"total":      total,
				"elapsed_ms": time.Since(startTime).Milliseconds(),
			},
		})
	}

	// Emit errors for paths that failed validation up front.
	errCount := len(preErrors)
	for i, errMsg := range preErrors {
		publishError(paths[i], errMsg, i+1)
	}

	if ctx.Err() != nil {
		return nil, p.emitTerminal(ctx, batchID, total, 0, errCount, startTime)
	}

	// --- Phase 1: parallel pre-processing (checksum, stat, copy, dimensions, palette) ---
	workers := runtime.NumCPU()

	g, gctx := errgroup.WithContext(ctx)
	g.SetLimit(workers)

	for i := range results {
		g.Go(func() error {
			if gctx.Err() != nil {
				return gctx.Err()
			}
			results[i] = p.preProcessOne(results[i])
			return nil
		})
	}

	_ = g.Wait() // individual errors are captured in results[i].err

	if ctx.Err() != nil {
		return nil, p.emitTerminal(ctx, batchID, total, 0, errCount, startTime)
	}

	// --- Phase 2: fast sequential DB inserts (ordered, consistent IDs) ---
	var created []store.Image
	var createdFrom []preProcessResult // parallel to created
	progressCounter := errCount

	for _, r := range results {
		if ctx.Err() != nil {
			break
		}
		progressCounter++

		if r.err != nil {
			os.Remove(r.destPath)
			errCount++
			publishError(r.sourcePath, r.err.Error(), progressCounter)
			continue
		}

		img, err := p.addToGallery(ctx, r, folderID)
		if err != nil {
			errCount++
			publishError(r.sourcePath, err.Error(), progressCounter)
			continue
		}

		created = append(created, *img)
		createdFrom = append(createdFrom, r)
	}

	if ctx.Err() != nil {
		return created, p.emitTerminal(ctx, batchID, total, len(created), errCount, startTime)
	}

	// --- Phase 3: parallel thumbnail generation + per-image event emission ---
	// Thumbnails are generated in parallel for speed. Each goroutine generates
	// thumbnails, updates the DB, then emits image_processed. Events arrive
	// out of order but the progress counter is correct via atomic increment.
	var progress atomic.Int64
	progress.Store(int64(errCount))

	tg, tgctx := errgroup.WithContext(ctx)
	tg.SetLimit(workers)

	for i := range created {
		tg.Go(func() error {
			if tgctx.Err() != nil {
				return tgctx.Err()
			}
			img := &created[i]

			p.generatePreviews(ctx, img, createdFrom[i])

			current := int(progress.Add(1))
			p.bus.Publish(events.Event{
				Type: events.ImageProcessed,
				Data: map[string]any{
					"batch_id":   batchID,
					"image":      img,
					"current":    current,
					"total":      total,
					"elapsed_ms": time.Since(startTime).Milliseconds(),
				},
			})
			return nil
		})
	}

	_ = tg.Wait()

	return created, p.emitTerminal(ctx, batchID, total, len(created), errCount, startTime)
}

// ImportFile adds one file to the gallery and returns it, or returns the image that already
// has the same content. Thumbnails follow in the background, so the caller can use the
// image right away.
func (p *Processor) ImportFile(ctx context.Context, path string) (*store.Image, error) {
	p.importFileMu.Lock()
	defer p.importFileMu.Unlock()

	if !filepath.IsAbs(path) {
		return nil, fmt.Errorf("%s is not an absolute path", path)
	}
	info, err := os.Stat(path)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, fmt.Errorf("%s is not a file", path)
	}
	ext := strings.ToLower(filepath.Ext(path))
	format, ok := supportedExtensions[ext]
	if !ok {
		return nil, fmt.Errorf("%s is not a supported image, GIF or video", path)
	}

	existing, err := p.findByContent(ctx, path)
	if err != nil || existing != nil {
		return existing, err
	}

	if err := os.MkdirAll(p.imagesDir, 0o755); err != nil {
		return nil, fmt.Errorf("create images dir: %w", err)
	}
	r := p.preProcessOne(preProcessResult{sourcePath: path, name: filepath.Base(path), ext: ext, format: format})
	if r.err != nil {
		os.Remove(r.destPath)
		return nil, r.err
	}
	img, err := p.addToGallery(ctx, r, nil)
	if err != nil {
		return nil, err
	}
	withPreviews := *img
	go func() {
		p.generatePreviews(context.WithoutCancel(ctx), &withPreviews, r)
		p.bus.Publish(events.NewGalleryChanged("images"))
	}()
	return img, nil
}

func (p *Processor) findByContent(ctx context.Context, path string) (*store.Image, error) {
	checksum, err := computeChecksum(path)
	if err != nil {
		return nil, fmt.Errorf("checksum: %w", err)
	}
	same, err := p.imageStore.GetAll(ctx, store.ImageQueryOpts{Checksum: "sha256:" + checksum})
	if err != nil {
		return nil, err
	}
	for i := range same.Data {
		if _, err := os.Stat(same.Data[i].Path); err == nil {
			return &same.Data[i], nil
		}
	}
	return nil, nil
}

func (p *Processor) addToGallery(ctx context.Context, r preProcessResult, folderID *int) (*store.Image, error) {
	created, err := p.imageStore.Create(ctx, []store.Image{{
		Name:       strings.TrimSuffix(r.name, r.ext),
		Path:       r.destPath,
		MediaType:  r.mediaType,
		Duration:   r.duration,
		Width:      r.width,
		Height:     r.height,
		Format:     r.format,
		FileSize:   r.fileSize,
		Checksum:   "sha256:" + r.checksum,
		Tags:       []string{},
		Colors:     r.colors,
		ImportedAt: time.Now(),
		SourcePath: r.sourcePath,
		FolderID:   folderID,
	}})
	if err != nil {
		return nil, err
	}
	return &created[0], nil
}

// generatePreviews writes the thumbnails, and a copy of the video that the app can play if
// it can't play the original. It fills them in on img.
func (p *Processor) generatePreviews(ctx context.Context, img *store.Image, source preProcessResult) {
	if source.needsBrowserPreview {
		path, err := p.thumbnailer.WriteBrowserVideoPreview(img.Path, img.ID)
		if err != nil {
			slog.Warn("browser video preview transcode failed",
				"image_id", img.ID, "codec", source.codec, "error", err)
		} else {
			img.PreviewPath = path
			if _, err := p.imageStore.Update(ctx, img.ID, map[string]any{"preview_path": path}); err != nil {
				slog.Warn("persist video preview path failed", "image_id", img.ID, "error", err)
			}
		}
	}

	thumbnails, err := p.thumbnailer.Generate(img.Path, img.ID, img.MediaType, img.PreviewPath)
	if err != nil {
		slog.Warn("thumbnail generation failed, continuing without thumbnails", "image_id", img.ID, "error", err)
		return
	}
	img.Thumbnails = thumbnails
	if _, err := p.imageStore.Update(ctx, img.ID, map[string]any{"thumbnails": thumbnails}); err != nil {
		slog.Warn("persist thumbnails failed", "image_id", img.ID, "error", err)
	}
}

// emitTerminal publishes the final batch event (complete or cancelled) and images_updated.
func (p *Processor) emitTerminal(ctx context.Context, batchID string, total, succeeded, failed int, startTime time.Time) error {
	eventType := events.ProcessingComplete
	if ctx.Err() != nil {
		eventType = events.ProcessingCancelled
	}
	p.bus.Publish(events.Event{
		Type: eventType,
		Data: map[string]any{
			"batch_id":   batchID,
			"total":      total,
			"succeeded":  succeeded,
			"failed":     failed,
			"elapsed_ms": time.Since(startTime).Milliseconds(),
		},
	})

	if succeeded > 0 {
		p.bus.Publish(events.NewGalleryChanged("images"))
	}

	return ctx.Err()
}

// preProcessOne handles the CPU/IO-bound work for a single file: stat, checksum,
// copy, dimensions, and palette extraction. Does not touch the database.
func (p *Processor) preProcessOne(r preProcessResult) preProcessResult {
	sourcePath, ext, format := r.sourcePath, r.ext, r.format

	info, err := os.Stat(sourcePath)
	if err != nil {
		r.err = fmt.Errorf("stat source: %w", err)
		return r
	}
	r.fileSize = info.Size()

	checksum, err := computeChecksum(sourcePath)
	if err != nil {
		r.err = fmt.Errorf("checksum: %w", err)
		return r
	}
	r.checksum = checksum

	destPath, err := system.ClaimUniquePath(filepath.Join(p.imagesDir, r.name), createNewFile)
	if err != nil {
		r.err = fmt.Errorf("create file: %w", err)
		return r
	}
	if err := copyFile(sourcePath, destPath); err != nil {
		os.Remove(destPath)
		r.err = fmt.Errorf("copy file: %w", err)
		return r
	}
	r.destPath = destPath

	r.mediaType = mediaTypeForExt(ext, format)
	if r.mediaType == "video" {
		if resolveTool("ffmpeg") == "" {
			r.err = fmt.Errorf("video import requires ffmpeg (install ffmpeg or ensure it is in PATH)")
			return r
		}
		if resolveTool("ffprobe") == "" {
			r.err = fmt.Errorf("video import requires ffprobe (install ffmpeg or ensure it is in PATH)")
			return r
		}
		meta, err := probeVideo(sourcePath)
		if err != nil {
			r.err = fmt.Errorf("probe video: %w", err)
			return r
		}
		r.width = meta.Width
		r.height = meta.Height
		r.duration = meta.Duration
		r.needsBrowserPreview = meta.NeedsBrowserPreview
		r.codec = meta.CodecName
		colors, perr := extractVideoPaletteColors(context.Background(), destPath, meta.Duration, meta.Width, meta.Height)
		if perr != nil {
			slog.Warn("video palette extraction failed, continuing without colors",
				"path", destPath, "error", perr)
			r.colors = []string{}
		} else {
			r.colors = colors
		}
		return r
	}

	width, height, err := getImageDimensions(sourcePath)
	if err != nil {
		r.err = fmt.Errorf("dimensions: %w", err)
		return r
	}
	r.width = width
	r.height = height

	colors, err := ExtractPalette(destPath, 5)
	if err != nil {
		slog.Warn("color palette extraction failed, continuing without colors",
			"path", destPath, "error", err)
		colors = []string{}
	}
	r.colors = colors

	return r
}

func mediaTypeForExt(ext, format string) string {
	if isVideoExtension(ext) {
		return "video"
	}
	if format == "gif" {
		return "gif"
	}
	return "image"
}

func isVideoExtension(ext string) bool {
	switch strings.ToLower(ext) {
	case ".mp4", ".webm", ".mkv", ".avi", ".mov":
		return true
	default:
		return false
	}
}

type probedVideo struct {
	Width     int
	Height    int
	Duration  float64
	CodecName string
	// Profile of the primary (largest-area) video stream from ffprobe (e.g. "Main", "Constrained Baseline").
	Profile string
	// NeedsBrowserPreview is true if any video stream needs an H.264 proxy for Chromium
	// (not only the primary/largest stream — multi-track MP4s may mix H.264 + HEVC).
	NeedsBrowserPreview bool
}

// needsBrowserVideoPreviewTranscode is true when the Electron/Chromium <video> tag
// often cannot decode the source (HEVC on Linux, etc.); we serve an H.264 proxy in preview_path.
func needsBrowserVideoPreviewTranscode(codec string) bool {
	switch strings.ToLower(strings.TrimSpace(codec)) {
	case "h264", "avc1", "avc", "vp8", "vp9":
		return false
	default:
		return true
	}
}

// h264Baseline4KChromiumIssue: Chromium/Electron often fails <video> decode (MEDIA_ERR_SRC_NOT_SUPPORTED)
// for H.264 Constrained Baseline at 4K even though ffprobe reports a "normal" h264 stream. A scaled
// libx264 Main proxy matches what luna-style encodes play reliably.
func h264Baseline4KChromiumIssue(codec, profile string, width, height int) bool {
	if strings.ToLower(strings.TrimSpace(codec)) != "h264" {
		return false
	}
	if width < 1920 && height < 1080 {
		return false
	}
	p := strings.ToLower(strings.TrimSpace(profile))
	return strings.Contains(p, "baseline") || strings.Contains(p, "constrained")
}

func probeVideo(path string) (probedVideo, error) {
	ffprobe := resolveTool("ffprobe")
	if ffprobe == "" {
		return probedVideo{}, fmt.Errorf("ffprobe not found in PATH or standard locations")
	}
	cmd := exec.Command(
		ffprobe,
		"-v", "error",
		"-print_format", "json",
		"-show_format",
		"-show_streams",
		path,
	)
	out, err := cmd.Output()
	if err != nil {
		return probedVideo{}, fmt.Errorf("ffprobe not available or failed: %w", err)
	}

	var parsed struct {
		Streams []struct {
			CodecType string `json:"codec_type"`
			CodecName string `json:"codec_name"`
			Profile   string `json:"profile"`
			Width     int    `json:"width"`
			Height    int    `json:"height"`
		} `json:"streams"`
		Format struct {
			Duration string `json:"duration"`
		} `json:"format"`
	}
	if err := json.Unmarshal(out, &parsed); err != nil {
		return probedVideo{}, fmt.Errorf("decode ffprobe output: %w", err)
	}

	// Use the largest video stream by pixel area for codec/dimensions. Some MP4s list a
	// small embedded preview/cover track (often H.264) before the main feature (e.g. HEVC);
	// taking only the first stream made needsBrowserVideoPreviewTranscode false and skipped
	// generating preview_path while Chromium still decoded the main unsupported codec.
	result := probedVideo{}
	bestArea := -1
	for _, s := range parsed.Streams {
		if s.CodecType == "video" {
			area := s.Width * s.Height
			if area > bestArea {
				bestArea = area
				result.CodecName = s.CodecName
				result.Profile = s.Profile
				result.Width = s.Width
				result.Height = s.Height
			}
		}
	}
	if bestArea <= 0 {
		for _, s := range parsed.Streams {
			if s.CodecType != "video" {
				continue
			}
			if s.CodecName != "" && result.CodecName == "" {
				result.CodecName = s.CodecName
				result.Profile = s.Profile
			}
			if result.Width == 0 && result.Height == 0 && s.Width > 0 && s.Height > 0 {
				result.Width = s.Width
				result.Height = s.Height
			}
		}
	}
	if parsed.Format.Duration != "" {
		var duration float64
		_, _ = fmt.Sscanf(parsed.Format.Duration, "%f", &duration)
		result.Duration = duration
	}
	if result.Width == 0 || result.Height == 0 {
		return probedVideo{}, fmt.Errorf("video stream dimensions not found")
	}
	for _, s := range parsed.Streams {
		if s.CodecType != "video" || strings.TrimSpace(s.CodecName) == "" {
			continue
		}
		if needsBrowserVideoPreviewTranscode(s.CodecName) {
			result.NeedsBrowserPreview = true
			break
		}
	}
	if !result.NeedsBrowserPreview {
		result.NeedsBrowserPreview = h264Baseline4KChromiumIssue(result.CodecName, result.Profile, result.Width, result.Height)
	}
	return result, nil
}

// computeChecksum returns the hex-encoded SHA-256 of a file.
func computeChecksum(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()

	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return fmt.Sprintf("%x", h.Sum(nil)), nil
}

// getImageDimensions decodes the image config to get width and height.
func getImageDimensions(path string) (int, int, error) {
	f, err := os.Open(path)
	if err != nil {
		return 0, 0, err
	}
	defer f.Close()

	cfg, _, err := image.DecodeConfig(f)
	if err != nil {
		return 0, 0, err
	}
	return cfg.Width, cfg.Height, nil
}

func createNewFile(path string) error {
	file, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o666)
	if err != nil {
		return err
	}
	return file.Close()
}

// copyFile copies a file from src to dst, removing dst on error.
func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()

	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	defer out.Close()

	if _, err := io.Copy(out, in); err != nil {
		os.Remove(dst)
		return err
	}
	if err := out.Sync(); err != nil {
		os.Remove(dst)
		return err
	}
	return nil
}

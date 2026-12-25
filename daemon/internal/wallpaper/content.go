package wallpaper

import (
	"crypto/sha256"
	"fmt"
	"os"
	"path/filepath"
	"strconv"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/image"
	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
)

// splitForMode crops a static image across monitors in extend mode. It returns nil
// when every monitor shows the whole file, as other media do even in extend mode.
func splitForMode(img *store.Image, mode monitor.MonitorMode, monitors []monitor.Monitor, splitter *image.Splitter) (map[string]string, error) {
	isStatic := backend.KindForMedia(img.MediaType) == backend.KindStaticImage
	if mode != monitor.ModeExtend || !isStatic || len(monitors) < 2 || splitter == nil {
		return nil, nil
	}
	cacheKey := strconv.Itoa(img.ID)
	if img.ID == 0 {
		cacheKey = filepath.Join(image.FileCropsDir, fmt.Sprintf("%x", sha256.Sum256([]byte(img.Path))))
	}
	return splitter.Split(img.Path, cacheKey, monitors)
}

// ImageFromFile describes a file that is not in the gallery. Its ID is 0.
func ImageFromFile(path string) (*store.Image, error) {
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
	mediaType, err := image.MediaTypeOf(path)
	if err != nil {
		return nil, err
	}
	return &store.Image{Name: filepath.Base(path), Path: path, MediaType: mediaType}, nil
}

func buildContent(img *store.Image, mon monitor.Monitor, splitPaths map[string]string, videoAudioDefault bool) (backend.Content, error) {
	switch kind := backend.KindForMedia(img.MediaType); kind {
	case backend.KindStaticImage:
		path := img.Path
		if p, ok := splitPaths[mon.Name]; ok {
			path = p
		}
		return backend.StaticImage{Path_: path}, nil

	case backend.KindGIF:
		return backend.GIF{Path_: img.Path}, nil

	case backend.KindVideo:
		return backend.Video{
			Path_:        img.Path,
			AudioEnabled: videoAudioDefault,
		}, nil

	case backend.KindWebWallpaper:
		if img.WebMeta == nil {
			return nil, fmt.Errorf("web wallpaper image %d has no web_meta", img.ID)
		}
		return backend.WebWallpaper{
			ManifestPath:      img.WebMeta.ManifestPath,
			Config:            MergedWallpaperConfigForImage(img),
			ParallaxDirection: ParallaxDirectionOverrideFromImage(img),
		}, nil

	default:
		return nil, fmt.Errorf("unsupported content kind %s", kind)
	}
}

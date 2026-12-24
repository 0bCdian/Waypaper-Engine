package wallpaper

import (
	"fmt"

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
	return splitter.Split(img.Path, img.ID, monitors)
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
			AudioEnabled: img.AudioEnabled && videoAudioDefault,
		}, nil

	case backend.KindWebWallpaper:
		if img.WebMeta == nil {
			return nil, fmt.Errorf("web wallpaper image %d has no web_meta", img.ID)
		}
		return backend.WebWallpaper{
			ManifestPath:      img.WebMeta.ManifestPath,
			PackageRoot:       img.WebMeta.PackageRoot,
			Config:            MergedWallpaperConfigForImage(img),
			ParallaxDirection: ParallaxDirectionOverrideFromImage(img),
		}, nil

	default:
		return nil, fmt.Errorf("unsupported content kind %s", kind)
	}
}

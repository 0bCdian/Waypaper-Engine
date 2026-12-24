package backend

import (
	"waypaper-engine/daemon/internal/monitor"
)

type Snapshot struct {
	Outputs []Output
}

type Output struct {
	Monitor monitor.Monitor
	Content Content
}

type ContentKind string

const (
	KindStaticImage  ContentKind = "static_image"
	KindGIF          ContentKind = "gif"
	KindVideo        ContentKind = "video"
	KindWebWallpaper ContentKind = "web_wallpaper"
)

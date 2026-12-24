// Command gentypes prints the TypeScript types of the daemon's JSON API.
// Run it from the daemon directory.
package main

import (
	"fmt"
	"os"
	"reflect"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/backend/awww"
	"waypaper-engine/daemon/internal/backend/feh"
	"waypaper-engine/daemon/internal/backend/hyprpaper"
	"waypaper-engine/daemon/internal/backend/mpvpaper"
	"waypaper-engine/daemon/internal/backend/swaybg"
	"waypaper-engine/daemon/internal/backend/walqt"
	"waypaper-engine/daemon/internal/config"
	"waypaper-engine/daemon/internal/events"
	"waypaper-engine/daemon/internal/handler/backendshandler"
	"waypaper-engine/daemon/internal/handler/foldershandler"
	"waypaper-engine/daemon/internal/handler/healthhandler"
	"waypaper-engine/daemon/internal/handler/httpjson"
	"waypaper-engine/daemon/internal/handler/imageshandler"
	"waypaper-engine/daemon/internal/handler/wallpaperhandler"
	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/playlist"
	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/themes"
)

var apiTypes = []namedType{
	{"DaemonError", reflect.TypeFor[httpjson.APIError]()},
	{"HealthResponse", reflect.TypeFor[healthhandler.HealthzResponse]()},
	{"DaemonInfo", reflect.TypeFor[healthhandler.InfoResponse]()},
	{"DaemonEventType", reflect.TypeFor[events.EventType]()},

	{"Pagination", reflect.TypeFor[store.Pagination]()},
	{"Image", reflect.TypeFor[store.Image]()},
	{"WebMeta", reflect.TypeFor[store.WebMeta]()},
	{"WebCapabilities", reflect.TypeFor[store.WebCapabilities]()},
	{"Folder", reflect.TypeFor[store.Folder]()},

	{"ImportImagesRequest", reflect.TypeFor[imageshandler.AddRequest]()},
	{"ImportImagesResponse", reflect.TypeFor[imageshandler.AddImagesResponse]()},
	{"ImportWebWallpaperRequest", reflect.TypeFor[imageshandler.ImportWebRequest]()},
	{"CancelImportResponse", reflect.TypeFor[imageshandler.CancelImportResponse]()},
	{"DeleteImagesRequest", reflect.TypeFor[imageshandler.DeleteRequest]()},
	{"DeleteImagesResponse", reflect.TypeFor[imageshandler.DeleteImagesResponse]()},
	{"TagsResponse", reflect.TypeFor[imageshandler.TagsResponse]()},

	{"FolderListResponse", reflect.TypeFor[foldershandler.FolderListResponse]()},
	{"FolderPathResponse", reflect.TypeFor[foldershandler.FolderPathResponse]()},
	{"CreateFolderRequest", reflect.TypeFor[foldershandler.CreateFolderRequest]()},
	{"DeleteFolderResponse", reflect.TypeFor[foldershandler.DeleteFolderResponse]()},
	{"MoveImagesRequest", reflect.TypeFor[foldershandler.MoveImagesRequest]()},
	{"MoveImagesResponse", reflect.TypeFor[foldershandler.MoveImagesResponse]()},

	{"Playlist", reflect.TypeFor[store.Playlist]()},
	{"PlaylistConfiguration", reflect.TypeFor[store.PlaylistConfiguration]()},
	{"PlaylistImage", reflect.TypeFor[store.PlaylistImage]()},
	{"PlaylistPlayback", reflect.TypeFor[store.PlaylistPlayback]()},
	{"ActivePlaylistInstance", reflect.TypeFor[playlist.ActivePlaylistInstance]()},
	{"StartPlaylistRequest", reflect.TypeFor[monitor.Target]()},

	{"Monitor", reflect.TypeFor[monitor.Monitor]()},
	{"MonitorMode", reflect.TypeFor[monitor.MonitorMode]()},
	{"SetWallpaperRequest", reflect.TypeFor[wallpaperhandler.SetWallpaperRequest]()},
	{"SetWallpaperResponse", reflect.TypeFor[wallpaperhandler.SetWallpaperResponse]()},
	{"WallpaperCurrent", reflect.TypeFor[wallpaperhandler.WallpaperCurrentResponse]()},
	{"WallpaperCurrentSlot", reflect.TypeFor[wallpaperhandler.WallpaperCurrentSlot]()},
	{"ImageHistoryEntry", reflect.TypeFor[store.ImageHistoryEntry]()},
	{"ImageHistorySource", reflect.TypeFor[store.HistorySource]()},
	{"ClearHistoryResponse", reflect.TypeFor[wallpaperhandler.ClearHistoryResponse]()},

	{"ActivateBackendResponse", reflect.TypeFor[backendshandler.ActivateBackendResponse]()},
	{"BackendInfo", reflect.TypeFor[backend.BackendInfo]()},
	{"BackendCapabilities", reflect.TypeFor[backend.Capabilities]()},
	{"ContentKind", reflect.TypeFor[backend.ContentKind]()},

	{"UnifiedConfig", reflect.TypeFor[config.Config]()},
	{"AppConfig", reflect.TypeFor[config.AppConfig]()},
	{"DaemonConfig", reflect.TypeFor[config.DaemonConfig]()},
	{"BackendSection", reflect.TypeFor[config.BackendSection]()},
	{"AutoPriorities", reflect.TypeFor[config.AutoPriorities]()},
	{"MonitorsConfig", reflect.TypeFor[config.MonitorsConfig]()},
	{"WallhavenConfig", reflect.TypeFor[config.WallhavenConfig]()},
	{"AwwwConfig", reflect.TypeFor[awww.Config]()},
	{"FehConfig", reflect.TypeFor[feh.Config]()},
	{"HyprpaperConfig", reflect.TypeFor[hyprpaper.Config]()},
	{"MpvpaperConfig", reflect.TypeFor[mpvpaper.Config]()},
	{"SwaybgConfig", reflect.TypeFor[swaybg.Config]()},
	{"WalQtConfig", reflect.TypeFor[walqt.Config]()},

	{"UserTheme", reflect.TypeFor[themes.Theme]()},
}

func main() {
	output, err := generate(apiTypes)
	if err != nil {
		fmt.Fprintln(os.Stderr, "gentypes:", err)
		os.Exit(1)
	}
	fmt.Print(output)
}

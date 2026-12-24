import { type App, Menu } from "electron";
import { goDaemonClient } from "../electron/goDaemonClient";
import { logger } from "../electron/logger";
import type { ActivePlaylistInstance, ImageHistoryEntry } from "../electron/daemon-go-types";

function scheduleLockedActivePlaylist(ap: ActivePlaylistInstance): boolean {
  const t = ap.playlist_type;
  return t === "time_of_day" || t === "day_of_week";
}

/** Calls `refresh` whenever something the tray menu shows has changed. */
export function onTrayMenuChange(refresh: () => void): void {
  for (const event of [
    "wallpaper_changed",
    "playlist_started",
    "playlist_stopped",
    "playlist_paused",
    "playlist_resumed",
  ]) {
    goDaemonClient.on(event, refresh);
  }
  goDaemonClient.on("gallery_changed", (data: { domain?: string }) => {
    if (data.domain === "history") refresh();
  });
}

function run(label: string, action: () => Promise<unknown>): () => void {
  return () => {
    action().catch((error) => logger.error({ err: error }, `Failed to ${label}`));
  };
}

export const trayMenu = async (app: App) => {
  let activePlaylists: ActivePlaylistInstance[] = [];
  let imageHistory: ImageHistoryEntry[] = [];

  try {
    const [playlists, history] = await Promise.all([
      goDaemonClient.playlists.getActivePlaylists(),
      goDaemonClient.images.getImageHistory(10),
    ]);
    activePlaylists = playlists || [];
    imageHistory = history || [];
  } catch (error) {
    console.error("Failed to fetch tray menu data:", error);
  }

  const playlistMenu: Array<Electron.MenuItemConstructorOptions | Electron.MenuItem> =
    activePlaylists.length > 0
      ? [
          {
            label: "Active playlists",
            submenu: activePlaylists.map((playlist) => ({
              label: `${playlist.playlist_name} on: ${playlist.monitors.join(", ")}`,
              submenu: [
                ...(scheduleLockedActivePlaylist(playlist)
                  ? []
                  : ([
                      {
                        label: "Next image",
                        click: run("get next image", () =>
                          goDaemonClient.playlists.nextPlaylistImage(playlist.playlist_id),
                        ),
                      },
                      {
                        label: "Previous image",
                        click: run("get previous image", () =>
                          goDaemonClient.playlists.previousPlaylistImage(playlist.playlist_id),
                        ),
                      },
                    ] as Electron.MenuItemConstructorOptions[])),
                {
                  label: playlist.paused ? "Resume" : "Pause",
                  click: playlist.paused
                    ? run("resume playlist", () =>
                        goDaemonClient.playlists.resumePlaylist(playlist.playlist_id),
                      )
                    : run("pause playlist", () =>
                        goDaemonClient.playlists.pausePlaylist(playlist.playlist_id),
                      ),
                },
                {
                  label: "Stop",
                  click: run("stop playlist", () =>
                    goDaemonClient.playlists.stopPlaylist(playlist.playlist_id),
                  ),
                },
              ],
            })),
          },
        ]
      : [];

  const imageHistoryMenu: Array<Electron.MenuItemConstructorOptions | Electron.MenuItem> =
    imageHistory.length > 0
      ? [
          {
            label: "Recent wallpapers",
            submenu: imageHistory.map((entry, index) => ({
              label: `${index + 1}. ${entry.image_name}`,
              click: run("set image from tray", () => {
                const monitor =
                  entry.mode === "extend" || entry.mode === "clone"
                    ? "*"
                    : (entry.monitors[0] ?? "*");
                return goDaemonClient.wallpaper.setWallpaper(entry.image_id, monitor, entry.mode);
              }),
            })),
          },
        ]
      : [];

  const clearHistoryMenu: Array<Electron.MenuItemConstructorOptions | Electron.MenuItem> =
    imageHistory.length > 0
      ? [
          {
            label: "Clear history",
            click: run("clear history", () => goDaemonClient.images.clearImageHistory()),
          },
          { type: "separator" },
        ]
      : [];

  const baseMenu: Array<Electron.MenuItemConstructorOptions | Electron.MenuItem> = [
    ...playlistMenu,
    ...imageHistoryMenu,
    ...clearHistoryMenu,
    {
      label: "Random Wallpaper",
      click: run("set random wallpaper", () => goDaemonClient.wallpaper.setRandomWallpaper()),
    },
    {
      label: "Quit",
      click: () => {
        app.exit();
      },
    },
  ];

  return Menu.buildFromTemplate(baseMenu);
};

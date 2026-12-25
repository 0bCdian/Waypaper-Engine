# Changelog

User-facing changes, newest first. Downloads are on [GitHub Releases](https://github.com/0bCdian/Waypaper-Engine/releases).

## 4.0.1 (2026-12-25)

- Links like "Open on Wallhaven" open in your browser instead of a window of the app.

## 4.0.0 (2026-12-25)

**Before you upgrade**

- Autostart entries need `waypaper-daemon start`. Plain `waypaper-daemon` now prints its help. `waypaper-engine daemon` and the AppImage's `--daemon` still start it.
- The CLI now covers what hotkeys and scripts need, and the app does the rest. `images`, `folders`, `wallpaper` and creating, editing or deleting playlists are gone. Use `set`, `random`, `next` and `previous`.
- `waypaper-daemon set` takes a file instead of an image ID.
- `waypaper-daemon playlist start evening` takes a playlist's name or ID instead of `--name`. The other playlist commands do too, and act on every running playlist without one.
- CLI output is plain text. Scripts need `--json`.
- `config set` takes a key and a value, like `config set app.theme nord`.
- Custom CSS themes no longer load. Themes in `~/.config/waypaper-engine/themes/` are now JSON. See [Themes](/manual/themes).
- Loop Studio is gone, with its YouTube downloads and video export. Videos already in your gallery stay.

Your gallery, playlists and settings carry over from 3.x.

**New**

- `waypaper-daemon set beach.jpg` adds an image, GIF or video to the gallery, unless it is already there, and shows it.
- The interface has been polished throughout, and fits windows down to 350 px wide.
- The Wallhaven page works like the gallery: click selects, double-click sets, and the info button opens the details. It can sort by Hot, reverse the order, and pick the period for Top List.
- Folders have back and forward buttons, and can be selected, moved and deleted together with images.
- Select, drag and reorder several images at once in the playlist strip, and double-click one to play from it.
- "Save as new" makes a new playlist from a saved one.
- Drag images into other apps, or copy them with `Ctrl+C`.
- `Ctrl`+wheel zooms the thumbnails.
- History is grouped by day.
- Picking a result in the settings search takes you to that setting.
- Search chips can be edited: click one, or reach it with `←` and press Enter.

**Fixed**

- Monitors plugged in while running are detected, and get their wallpaper back.
- Unsaved playlist changes are kept when you switch monitors, leave the page or restart.
- Shuffled playlists follow their order with Next and Previous, and playlists catch up after a suspend.
- Starting a running playlist on other monitors no longer leaves it running on the old ones.
- With some monitors selected, setting a wallpaper no longer changes all of them.
- Importing an image with the same name as another no longer overwrites it.
- Dropped files and URLs go into the open folder.
- BMP and TIFF images can be imported again.
- Images downloaded from Wallhaven or a URL keep their name, and no longer leave a copy in `/tmp`.
- Renaming an HTML wallpaper no longer breaks it.
- The "Default Video Audio" setting works, and videos show their length.
- Deleting a folder with its contents also deletes the image files.
- Backend settings with an unknown value are rejected, with the list of valid ones.
- Switching to a backend that isn't installed no longer stops the current one.
- Stopping and restarting the daemon from the settings works.

**For API users**

- `/wallpaper/set` and `/wallpaper/random` take a `monitors` list instead of `monitor`. Leave it out for every monitor. `/wallpaper/set` also takes a `path`.
- New: `POST /playlists/{id}/jump` shows a given image of a running playlist, and `monitor_connected` and `monitor_disconnected` events are sent.
- `PATCH /images/{id}` with a `name` no longer changes `path`, and images no longer have `audio_enabled` or `is_selected`.
- `/images/history` only takes `limit`, `/healthz` no longer returns `monitor_stack_version` and `monitor_provider_order`, and running playlists no longer have `previous_image_id` and `next_image_id`.
- Removed: `GET /folders/{id}`, `GET /monitors/{name}`, `GET /config/{section}`, `GET /capabilities`, `GET /playlists/active/{monitor}`, `GET /images/{id}/thumbnail`, `POST /images/select-all`, `POST /images/{id}/video-loop-export` and `POST /images/{id}/extract-video-palette`.
- Removed settings: `app.sort_by`, `app.sort_order`, `backend.transition_duration_seconds`, and wal-qt's `fill_color`, `expected_service` and `expected_api_version`. Config files that still have them load fine.

## 3.3.0 (2026-10-10)

- New `next` and `previous` commands step through the wallpaper history.
- Removed the `images count` and `images rename` commands.

## 3.2.0 (2026-10-09)

- Breaking for scripts: `waypaper-daemon playlist start` takes `--monitors` and `--extend` instead of `--monitor` and `--mode`, and `POST /playlists/{id}/start` takes `{monitors, extend}`. See the [CLI](/reference/cli) and [API](/reference/api) references.
- Playlists remember the monitors you asked for, so booting once with a monitor asleep no longer pins the playlist to the rest.
- Fixed a playlist timer bug that could briefly blank an output about 30 seconds after a change.

## 3.1.1 (2026-07-26)

- Fixed the wal-qt wallpaper missing after a cold boot.
- Fixed the monitor modal showing no thumbnail on a fresh start with auto backend selection.
- Fixed playlists restoring wrongly after a restart or resume: paused playlists starting unpaused, missed changes, and a wrong progress bar.
- The GUI resyncs with the daemon after suspend and after the event stream reconnects.
- The "Allow network for HTML wallpapers" setting now actually reaches wal-qt.
- Fixed a daemon panic when switching backends with none active.

## 3.1.0 (2026-07-12)

- New hue filter strip in the gallery: 12 hue swatches plus one for neutrals. Click to filter, click again to clear.
- New Rainbow sort, ordering by hue with neutrals last.
- New colour picker that adds a `near:#hex~25` token to the search bar.
- The Choose Display preview now fits any monitor arrangement, with larger monitor miniatures.

## 3.0.0 (2026-05-22)

A rewrite, not a drop-in upgrade from v2: your v2 gallery and playlists are not migrated. See [Coming from v2](/manual/troubleshooting#coming-from-v2).

- A Go daemon replaces the Node backend and keeps playlists running when you close the window.
- New `waypaper-daemon` CLI and an HTTP API with live events. See the [CLI](/reference/cli), [API](/reference/api) and [events](/reference/events) references.
- Backends: awww, hyprpaper, swaybg, feh, mpvpaper and wal-qt, plus an auto mode that picks one per media type. See [Backends](/manual/backends).
- HTML wallpapers through wal-qt. See [HTML wallpapers](/manual/html-wallpapers).
- Loop Studio and Shader Studio (beta). See [Studios](/manual/studios).
- Per-monitor wallpaper previews in the monitor modal.
- New UI: drawer layout, font presets, more themes, UI scale. See [Themes](/manual/themes).
- Better Wallhaven browsing. See [Wallhaven](/manual/wallhaven).
- Data moved to `~/.local/share/waypaper-engine/`.
- Playlist type `never` is now `manual`, and the per-playlist "show animations" toggle is gone.
- `swww` is now `awww`.
- The v2 `scripts` folder is gone; use `waypaper-daemon events`. See [Scripting & hooks](/manual/scripting).

## 2.x (2024 to 2025)

- 2.0.4 (2025-02-03): dependency fixes.
- 2.0.3, 2.0.2 (2024-05): small fixes; 2.0.2 started publishing an AppImage.
- 2.0.1 (2024-05-07): fixed a first-boot database crash and images missing from the gallery on first boot.
- 2.0.0 (2024-05-06): per-monitor playlists, faster stretched wallpapers, playlist control from the CLI, multi-select, a history of the last 10 images, and a `scripts` folder run on every image set.

## 1.x (2023 to 2024)

Releases 1.2.0 to 1.2.8 were the original app. See the [GitHub releases](https://github.com/0bCdian/Waypaper-Engine/releases).

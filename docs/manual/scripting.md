# Scripting & hooks

`waypaper-daemon` is a full CLI, so keybinds and scripts can drive wallpapers without the GUI. The daemon also streams an event whenever the wallpaper changes, which is how you re-theme the rest of your desktop.

The CLI talks to a running daemon over its Unix socket. If it isn't up, commands fail with "the daemon is not running". The GUI starts it for you; otherwise start it from your compositor config (see [Keybinds](#keybinds)).

## Run a script on every wallpaper change

There's no `on_change` config option. `waypaper-daemon events` prints each event as one JSON line, so a hook is a loop over that output:

```bash
waypaper-daemon events --types wallpaper_changed
```

Useful fields in `data`: `path` (the file; for a web wallpaper, its entry HTML), `media_type` (`image`, `video` or `web`; check it before feeding `path` to a colour tool), `colors` (the gallery palette, if it has one), `monitors`, `mode`, `source` and `backend`. Full payloads in [Events](/reference/events), flags in the [CLI reference](/reference/cli).

### pywal

![pywal re-theming a terminal when the wallpaper changes](/media/pywall.webp)

Needs `jq` and `wal`. `-n` stops pywal setting the wallpaper itself, `-q` keeps it quiet.

```bash
#!/usr/bin/env bash
waypaper-daemon events --types wallpaper_changed |
while read -r event; do
	[[ $(jq -r '.data.media_type' <<<"$event") == image ]] || continue
	img=$(jq -r '.data.path' <<<"$event")
	[[ -f $img ]] && wal -i "$img" -n -q
done
```

### wallust and matugen

Same loop, swap the line inside it (third-party tools, so check `--help` for your version):

```bash
[[ -f $img ]] && wallust run "$img"
[[ -f $img ]] && matugen image "$img"
```

### Keep it running

`events` exits when the daemon goes away, and errors straight away if it isn't up yet. Wrap the loop in a retry and start it from your compositor config:

```bash
#!/usr/bin/env bash
while true; do
	waypaper-daemon events --types wallpaper_changed |
	while read -r event; do
		[[ $(jq -r '.data.media_type' <<<"$event") == image ]] || continue
		wal -i "$(jq -r '.data.path' <<<"$event")" -n -q
	done
	sleep 2
done
```

```ini
# Hyprland
exec-once = ~/.config/waypaper-hooks/retheme.sh
```

A slow tool blocks the loop and events queue behind it; run the heavy part with `&` if you change wallpapers a lot.

### Raw SSE

`events` wraps `GET /events`, a Server-Sent Events stream, so `curl` works too (leave off `?types=` for everything):

```bash
curl -sN --unix-socket "$XDG_RUNTIME_DIR/waypaper-engine.sock" \
  "http://localhost/events?types=wallpaper_changed"
```

## Keybinds

Autostart the daemon, then bind the commands you want:

```ini
# Hyprland (hyprland.conf)
exec-once = waypaper-daemon start

bind = SUPER, W, exec, waypaper-daemon random
bind = SUPER SHIFT, W, exec, waypaper-daemon random --monitor DP-1
bind = SUPER, B, exec, waypaper-daemon set ~/Pictures/beach.jpg
bind = SUPER, bracketright, exec, waypaper-daemon next
bind = SUPER, bracketleft, exec, waypaper-daemon previous
bind = SUPER, P, exec, waypaper-daemon playlist next
```

```ini
# sway (config)
exec waypaper-daemon start
bindsym $mod+w exec waypaper-daemon random
bindsym $mod+bracketright exec waypaper-daemon next
```

- `next` and `previous` walk your wallpaper history; they don't advance a playlist (use `playlist next`, see [Playlists](/manual/playlists)).
- `set` shows an image, GIF or video from anywhere on disk without adding it to the gallery or the history. It comes back after a restart, as long as the file is still there. HTML wallpapers have to be imported first.
- `random` and `set` take `--monitor/-m` (default: every monitor) and `--mode` (`individual`, `clone` or `extend`).
- Commands that change something print nothing, and exit with an error if they fail. `status` and the lists print text; add `--json` for scripts.

::: tip Bind does nothing?
Compositors run `exec` with their own environment. Use the full path (`~/.local/bin/waypaper-daemon`) and check `waypaper-daemon status`.
:::

Building against the HTTP API directly? Start with the [API reference](/reference/api).

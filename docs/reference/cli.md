# CLI reference

`waypaper-daemon start` runs the daemon. The other commands talk to a running daemon over its Unix socket. Actions print nothing when they succeed. The global `--json` flag prints JSON for scripting.

## Global flags

| Flag | Shorthand | Default | Description |
| --- | --- | --- | --- |
| `--config` | `-c` |  | config file path (default: $XDG_CONFIG_HOME/waypaper-engine/config.toml) |
| `--json` |  | `false` | print the daemon's JSON reply (for scripting) |

## waypaper-daemon backends

```sh
waypaper-daemon backends
```

List wallpaper backends

## waypaper-daemon backends activate

```sh
waypaper-daemon backends activate <name>
```

Switch to another wallpaper backend

## waypaper-daemon config

```sh
waypaper-daemon config
```

Read and change settings

## waypaper-daemon config get

```sh
waypaper-daemon config get [key]
```

Print a setting, a section or the whole config

```sh
waypaper-daemon config get app.theme
```

## waypaper-daemon config set

```sh
waypaper-daemon config set <key> <value>
```

Change a setting

```sh
waypaper-daemon config set app.theme nord
waypaper-daemon config set backend.awww.resize fit
```

## waypaper-daemon events

```sh
waypaper-daemon events [flags]
```

Connect to the daemon's SSE event stream and print each event as a
JSON line to stdout. Useful for scripting and piping.

Example:
  waypaper-daemon events --types wallpaper_changed,playlist_started

| Flag | Shorthand | Default | Description |
| --- | --- | --- | --- |
| `--types` |  |  | comma-separated event types to filter (e.g. wallpaper_changed,playlist_started) |

## waypaper-daemon monitors

```sh
waypaper-daemon monitors [flags]
```

List connected monitors

| Flag | Shorthand | Default | Description |
| --- | --- | --- | --- |
| `--direct` |  | `false` | detect monitors without the daemon (for bug reports) |

## waypaper-daemon next

```sh
waypaper-daemon next
```

Go to the next wallpaper in the history

## waypaper-daemon playlist

```sh
waypaper-daemon playlist
```

Control playlists

Aliases: `pl`

## waypaper-daemon playlist list

```sh
waypaper-daemon playlist list
```

List playlists

Aliases: `ls`

## waypaper-daemon playlist next

```sh
waypaper-daemon playlist next [name or ID]
```

Show the next image of a playlist, or every running one if none is given

## waypaper-daemon playlist pause

```sh
waypaper-daemon playlist pause [name or ID]
```

Pause a playlist, or every running one if none is given

## waypaper-daemon playlist previous

```sh
waypaper-daemon playlist previous [name or ID]
```

Show the previous image of a playlist, or every running one if none is given

Aliases: `prev`

## waypaper-daemon playlist resume

```sh
waypaper-daemon playlist resume [name or ID]
```

Resume a paused playlist, or every running one if none is given

## waypaper-daemon playlist start

```sh
waypaper-daemon playlist start <name or ID> [flags]
```

Start a playlist

| Flag | Shorthand | Default | Description |
| --- | --- | --- | --- |
| `--extend` |  | `false` | span one image across the monitors instead of cloning it |
| `--monitor` | `-m` | `[]` | monitor names, comma-separated or repeated (default: all connected) |

## waypaper-daemon playlist stop

```sh
waypaper-daemon playlist stop [name or ID]
```

Stop a playlist, or every running one if none is given

## waypaper-daemon previous

```sh
waypaper-daemon previous
```

Go to the previous wallpaper in the history

Aliases: `prev`

## waypaper-daemon random

```sh
waypaper-daemon random [flags]
```

Set a random wallpaper from the gallery

| Flag | Shorthand | Default | Description |
| --- | --- | --- | --- |
| `--mode` |  | `individual` | monitor mode (individual, clone, extend) |
| `--monitor` | `-m` | `[]` | monitor names, comma-separated or repeated (default: all connected) |

## waypaper-daemon set

```sh
waypaper-daemon set <file> [flags]
```

Set an image, GIF or video file as the wallpaper, without adding it to the gallery

| Flag | Shorthand | Default | Description |
| --- | --- | --- | --- |
| `--mode` |  | `individual` | monitor mode (individual, clone, extend) |
| `--monitor` | `-m` | `[]` | monitor names, comma-separated or repeated (default: all connected) |

## waypaper-daemon start

```sh
waypaper-daemon start [flags]
```

Start the daemon

| Flag | Shorthand | Default | Description |
| --- | --- | --- | --- |
| `--lock-path` |  |  | override PID lock file path (for testing) |
| `--log-level` | `-l` |  | override log level (debug, info, warn, error) |

## waypaper-daemon status

```sh
waypaper-daemon status
```

Show the daemon, the current wallpapers and the running playlists

## waypaper-daemon stop

```sh
waypaper-daemon stop
```

Stop the running daemon

## waypaper-daemon version

```sh
waypaper-daemon version
```

Print daemon version

# Themes & fonts

Pick a colour palette and font preset in **Settings → General → Theme & Appearance** (and **Typography**). They apply instantly.

## Pick a theme

1. Open **Settings → General → Theme & Appearance**.
2. Expand **Application Theme**.
3. Filter with the search box or **All / Light / Dark**, then click a pill.

The default is **Kolision Raw** (light) or **Kolision Raw Dark**, following your system on first launch. Set it in `config.toml`, or from the CLI ([Config](/reference/config)). The value is the palette's lowercase-with-dashes name, like `catppuccin-mocha`.

```toml
[app]
theme = "gruvbox-material"
```

```bash
waypaper-daemon config set app '{"theme":"nord"}'
```

## Palettes

| Dark | Light |
| --- | --- |
| 80s Vibe | 80s Vibe Light |
| Catppuccin Mocha | Catppuccin Latte |
| Everforest | Everforest Light |
| Gruvbox | Gruvbox Light |
| Gruvbox Material | Gruvbox Material Light |
| Kanagawa | Kanagawa Light |
| Kolision Raw Dark | Kolision Raw |
| Monokai | Monokai Light |
| Nord | Nord Light |
| Solarized | Solarized Light |
| Tokyo Night | Tokyo Day |
| | Dracula Light |

The picker also lists DaisyUI's stock themes (Light, Dark, Cupcake, Bumblebee, Emerald, Synthwave, Retro, Halloween, Forest, Lo-fi, Pastel, Wireframe, Black, Dracula, CMYK, Autumn, Business, Acid, Lemonade, Night, Dim). The palettes above win on name clashes.

## Fonts

**Settings → General → Typography** has four presets:

| Preset (`font_preset`) | You get |
| --- | --- |
| Shipped (Kolision) (`bundled`, default) | Inter for text, Space Grotesk for headings, JetBrains Mono for code |
| Google Sans (`google_sans`) | Google Sans Flex for text and headings, JetBrains Mono for code |
| Follow system (`system`) | Your OS UI fonts and a system monospace |
| Custom (`custom`) | Your own CSS `font-family` stacks for body, display and mono |

For Custom, use installed font names. An empty field keeps the shipped font for that role. Stacks can't contain `;`, `{` or `}` and are cut at 400 characters.

```toml
[app]
font_preset = "custom"
font_family_body = "\"Fira Sans\", sans-serif"
font_family_display = "\"Fira Sans\", sans-serif"
font_family_mono = "\"Fira Code\", monospace"
```

## Your own themes

Save a JSON file in `~/.config/waypaper-engine/themes/`. It shows up under **Custom** in the picker, and edits apply while the app is open. The file name is the theme name, so `my-theme.json` is `my-theme`. A file named like a built-in theme replaces it.

```json
{
  "displayName": "My Theme",
  "category": "dark",
  "palette": {
    "background": "#2e3440",
    "lighter_background": "#3b4252",
    "selection": "#434c5e",
    "foreground": "#d8dee9",
    "muted": "#4c566a",
    "accent": "#81a1c1",
    "red": "#bf616a",
    "yellow": "#ebcb8b",
    "green": "#a3be8c",
    "cyan": "#88c0d0",
    "blue": "#81a1c1",
    "magenta": "#b48ead"
  }
}
```

`category` is `dark` or `light`. The palette needs all twelve colours as `#rrggbb` values. Text on coloured buttons is picked for contrast.

Add `tokens` to set any [DaisyUI theme variable](https://daisyui.com/docs/themes/) directly, without the leading `--`:

```json
"tokens": {
  "color-primary": "#88c0d0",
  "radius-box": "1rem",
  "border": "2px"
}
```

`tokens` win over `palette`. A theme can leave out `palette` if it sets every colour token.

## Switch from a script

Changing the theme setting repaints an open window at once, and a closed one uses it at the next start:

```bash
waypaper-daemon config set app '{"theme":"my-theme"}'
```

To follow another program's colours, have it overwrite one theme file and select that theme. Write to a temporary file and rename it, so a half-written file is never read:

```bash
themes=~/.config/waypaper-engine/themes
cp generated.json "$themes/desktop.json.tmp" && mv "$themes/desktop.json.tmp" "$themes/desktop.json"
waypaper-daemon config set app '{"theme":"desktop"}'
```

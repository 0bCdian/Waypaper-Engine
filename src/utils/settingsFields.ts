export interface SettingField {
  key: string;
  label: string;
  description: string;
  type: "text" | "number" | "select" | "checkbox";
  options?: Array<{ value: string; label: string }>;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
}

interface SettingFieldGroup {
  title: string;
  fields: SettingField[];
}

export const BEHAVIOR_FIELDS: SettingField[] = [
  {
    key: "kill_daemon_on_exit",
    label: "Kill Daemon on Exit",
    description: "Terminate the background daemon when the application closes",
    type: "checkbox",
  },
  {
    key: "notifications",
    label: "Notifications",
    description: "Enable desktop notifications for wallpaper changes",
    type: "checkbox",
  },
  {
    key: "start_minimized",
    label: "Start Minimized",
    description: "Start the application minimized to system tray",
    type: "checkbox",
  },
  {
    key: "minimize_instead_of_close",
    label: "Minimize Instead of Close",
    description: "Minimize to tray instead of closing the application",
    type: "checkbox",
  },
  {
    key: "show_monitor_modal_on_start",
    label: "Show Monitor Modal on Start",
    description: "Show monitor selection modal when starting the application",
    type: "checkbox",
  },
  {
    key: "startup_intro",
    label: "Play intro on first launch",
    description: "Show the short full-screen intro the first time the app opens",
    type: "checkbox",
  },
];

export const DAEMON_FIELD_GROUPS: SettingFieldGroup[] = [
  {
    title: "Storage",
    fields: [
      {
        key: "database_dir",
        label: "Database Directory",
        description: "Directory where CloverDB database files are stored",
        type: "text",
        placeholder: "~/.local/share/waypaper-engine/db",
      },
      {
        key: "images_dir",
        label: "Images Directory",
        description: "Directory where imported images are cached",
        type: "text",
        placeholder: "~/.local/share/waypaper-engine/images",
      },
      {
        key: "thumbnails_dir",
        label: "Thumbnails Directory",
        description: "Directory where generated thumbnails are stored",
        type: "text",
        placeholder: "~/.cache/waypaper-engine/thumbnails",
      },
    ],
  },
  {
    title: "Communication",
    fields: [
      {
        key: "socket_path",
        label: "Socket Path",
        description: "Unix socket path for daemon communication",
        type: "text",
        placeholder: "/run/user/1000/waypaper-engine.sock",
      },
      {
        key: "compositor",
        label: "Compositor",
        description: "Compositor detection mode",
        type: "select",
        options: [
          { value: "auto", label: "Auto-detect" },
          { value: "wayland", label: "Wayland" },
          { value: "x11", label: "X11" },
        ],
      },
    ],
  },
  {
    title: "Logging",
    fields: [
      {
        key: "log_level",
        label: "Log Level",
        description: "Minimum log level to record",
        type: "select",
        options: [
          { value: "debug", label: "Debug" },
          { value: "info", label: "Info" },
          { value: "warn", label: "Warning" },
          { value: "error", label: "Error" },
        ],
      },
      {
        key: "log_file",
        label: "Log File",
        description: "Path to the daemon log file",
        type: "text",
        placeholder: "~/.local/share/waypaper-engine/daemon.log",
      },
      {
        key: "log_max_size_mb",
        label: "Log Max Size (MB)",
        description: "Maximum size of log file in megabytes before rotation",
        type: "number",
        min: 1,
        max: 1000,
        step: 1,
      },
      {
        key: "log_max_backups",
        label: "Log Max Backups",
        description: "Maximum number of rotated log file backups to keep",
        type: "number",
        min: 1,
        max: 10,
        step: 1,
      },
    ],
  },
];

const awwwDisplayFields: SettingField[] = [
  {
    key: "awww.resize",
    label: "Resize Mode",
    description: "How the image is fitted to the monitor",
    type: "select",
    options: [
      { value: "crop", label: "Crop (cover, preserve aspect ratio)" },
      { value: "fit", label: "Fit (contain, letterbox)" },
      { value: "no", label: "No Resize (native resolution)" },
      { value: "stretch", label: "Stretch (fill, ignore aspect ratio)" },
    ],
  },
  {
    key: "awww.fill_color",
    label: "Fill Color",
    description: 'Color for empty space when resize is "Fit" (hex without #)',
    type: "text",
    placeholder: "000000",
  },
  {
    key: "awww.filter_type",
    label: "Filter Type",
    description: "Resampling filter used when resizing images",
    type: "select",
    options: [
      { value: "Lanczos3", label: "Lanczos3" },
      { value: "Bilinear", label: "Bilinear" },
      { value: "CatmullRom", label: "CatmullRom" },
      { value: "Mitchell", label: "Mitchell" },
      { value: "Nearest", label: "Nearest" },
    ],
  },
];

const awwwTransitionFields: SettingField[] = [
  {
    key: "awww.transition_type",
    label: "Transition Type",
    description: "Type of transition effect when changing wallpapers",
    type: "select",
    options: [
      { value: "none", label: "None" },
      { value: "simple", label: "Simple" },
      { value: "fade", label: "Fade" },
      { value: "left", label: "Left" },
      { value: "right", label: "Right" },
      { value: "top", label: "Top" },
      { value: "bottom", label: "Bottom" },
      { value: "wipe", label: "Wipe" },
      { value: "wave", label: "Wave" },
      { value: "grow", label: "Grow" },
      { value: "center", label: "Center" },
      { value: "any", label: "Any" },
      { value: "outer", label: "Outer" },
      { value: "random", label: "Random" },
    ],
  },
  {
    key: "awww.transition_duration",
    label: "Transition duration (seconds)",
    description:
      "Length of awww transition animations (seconds). Passed to awww as --transition-duration.",
    type: "number",
    min: 0,
    max: 120,
    step: 0.1,
  },
  {
    key: "awww.transition_step",
    label: "Transition Step",
    description: "Step size for transition effects (0-255)",
    type: "number",
    min: 0,
    max: 255,
    step: 1,
  },
  {
    key: "awww.transition_angle",
    label: "Transition Angle",
    description: "Angle for directional transitions (0-360 degrees)",
    type: "number",
    min: 0,
    max: 360,
    step: 1,
  },
  {
    key: "awww.transition_pos",
    label: "Transition Position",
    description: "Starting position for transitions",
    type: "select",
    options: [
      { value: "center", label: "Center" },
      { value: "top", label: "Top" },
      { value: "bottom", label: "Bottom" },
      { value: "left", label: "Left" },
      { value: "right", label: "Right" },
      { value: "top-left", label: "Top Left" },
      { value: "top-right", label: "Top Right" },
      { value: "bottom-left", label: "Bottom Left" },
      { value: "bottom-right", label: "Bottom Right" },
    ],
  },
  {
    key: "awww.transition_bezier",
    label: "Transition Bezier",
    description: "Bezier curve parameters (x1,y1,x2,y2)",
    type: "text",
    placeholder: "0.25,0.1,0.25,1",
  },
  {
    key: "awww.transition_wave",
    label: "Transition Wave",
    description: "Wave parameters for wave transitions",
    type: "text",
    placeholder: "0,0,0,0",
  },
  {
    key: "awww.transition_fps",
    label: "Transition FPS",
    description: "Target frames per second for the transition animation",
    type: "number",
    min: 1,
    max: 244,
    step: 1,
  },
  {
    key: "awww.invert_y",
    label: "Invert Y",
    description: "Invert the y-axis for transition animations",
    type: "checkbox",
  },
];

const awwwDaemonFields: SettingField[] = [
  {
    key: "awww.daemon_format",
    label: "Daemon pixel format",
    description:
      "wl_shm format passed to awww-daemon --format. 3-channel formats use ~3/4 the memory; bgr avoids a byte swap when decoding. Applies after the next awww-daemon restart — and only when waypaper started the daemon itself.",
    type: "select",
    options: [
      { value: "", label: "Default (argb)" },
      { value: "argb", label: "argb" },
      { value: "abgr", label: "abgr" },
      { value: "rgb", label: "rgb" },
      { value: "bgr", label: "bgr" },
    ],
  },
];

const fehDisplayFields: SettingField[] = [
  {
    key: "feh.mode",
    label: "Display Mode",
    description: "How the image is fitted to the screen",
    type: "select",
    options: [
      { value: "fill", label: "Fill (cover + crop)" },
      { value: "scale", label: "Scale (fit, letterbox)" },
      { value: "tile", label: "Tile (repeat)" },
      { value: "center", label: "Center (no scaling)" },
      { value: "max", label: "Max (fit + fill remainder)" },
    ],
  },
];

const hyprpaperDisplayFields: SettingField[] = [
  {
    key: "hyprpaper.fit_mode",
    label: "Fit Mode",
    description: "How hyprpaper scales the wallpaper image",
    type: "select",
    options: [
      { value: "cover", label: "Cover" },
      { value: "contain", label: "Contain" },
      { value: "tile", label: "Tile" },
      { value: "fill", label: "Fill" },
    ],
  },
];

const hyprpaperAdvancedFields: SettingField[] = [
  {
    key: "hyprpaper.config_path",
    label: "Config Path Override",
    description:
      "Custom path for hyprpaper.conf (leave empty for default ~/.config/hypr/hyprpaper.conf)",
    type: "text",
    placeholder: "~/.config/hypr/hyprpaper.conf",
  },
];

const mpvpaperFields: SettingField[] = [
  {
    key: "mpvpaper.mpv_options",
    label: "mpv options",
    description:
      'Forwarded to mpvpaper -o (e.g. "loop"). When a video has audio disabled, "no-audio" is prepended automatically.',
    type: "text",
    placeholder: "loop",
  },
  {
    key: "mpvpaper.verbose",
    label: "Verbosity",
    description: "0 = off, 1 = mpvpaper -v, 2 = -vv",
    type: "number",
    min: 0,
    max: 2,
    step: 1,
  },
  {
    key: "mpvpaper.auto_pause",
    label: "Auto-pause when hidden (-p)",
    description: "Ask mpvpaper to pause mpv when the wallpaper surface is hidden (best-effort)",
    type: "checkbox",
  },
  {
    key: "mpvpaper.auto_stop",
    label: "Auto-stop when hidden (-s)",
    description:
      "Ask mpvpaper to stop mpv when hidden; saves more resources than pause (best-effort)",
    type: "checkbox",
  },
  {
    key: "mpvpaper.layer",
    label: "Layer (-l)",
    description: "Optional wlroots layer-shell layer name (leave empty for mpvpaper default)",
    type: "text",
    placeholder: "",
  },
  {
    key: "mpvpaper.slideshow_secs",
    label: "Slideshow interval (seconds)",
    description: "If greater than 0, passes mpvpaper -n (slideshow mode). 0 disables.",
    type: "number",
    min: 0,
    max: 86400,
    step: 1,
  },
];

const swaybgDisplayFields: SettingField[] = [
  {
    key: "swaybg.fit_mode",
    label: "Fit Mode",
    description: "How swaybg scales the wallpaper image (mapped to swaybg --mode)",
    type: "select",
    options: [
      { value: "stretch", label: "Stretch (fill, ignore aspect ratio)" },
      { value: "fit", label: "Fit (contain, letterbox)" },
      { value: "fill", label: "Fill (cover, crop)" },
      { value: "center", label: "Center (no scaling)" },
      { value: "tile", label: "Tile (repeat)" },
    ],
  },
];

const walQtTransitionFields: SettingField[] = [
  {
    key: "walqt.transition",
    label: "Transition Type",
    description: "Transition style used by wal-qt.",
    type: "select",
    options: [
      { value: "none", label: "None" },
      { value: "fade", label: "Fade" },
      { value: "left", label: "Wipe — left" },
      { value: "right", label: "Wipe — right" },
      { value: "top", label: "Wipe — top" },
      { value: "bottom", label: "Wipe — bottom" },
      { value: "wipe", label: "Wipe" },
      { value: "grow", label: "Grow" },
      { value: "outer", label: "Outer" },
      { value: "wave", label: "Wave" },
      { value: "center", label: "Center" },
      { value: "any", label: "Any" },
      { value: "random", label: "Random" },
      { value: "blur_through", label: "Blur through" },
    ],
  },
  {
    key: "walqt.duration_ms",
    label: "Transition duration (seconds)",
    description:
      "How long image transitions run in wal-qt. Saved as milliseconds in the daemon config.",
    type: "number",
    min: 0,
    max: 120,
    step: 0.1,
  },
  {
    key: "walqt.transition_bezier",
    label: "Transition easing (Bézier)",
    description:
      "CSS cubic-bezier(x1,y1,x2,y2) control points for how transition progress runs over time (comma-separated). Applies on the next wallpaper change.",
    type: "text",
    placeholder: "0.54,0,0.34,0.99",
  },
  {
    key: "walqt.transition_angle_deg",
    label: "Wipe / wave angle (degrees)",
    description:
      "Angle for generic wipe and wave transitions (0–360). Left/right/top/bottom presets ignore this and use fixed angles.",
    type: "number",
    min: 0,
    max: 360,
    step: 1,
  },
  {
    key: "walqt.transition_origin_x_percent",
    label: "Grow / outer origin X (%)",
    description:
      "Horizontal origin (0 = left, 100 = right). Negative or >100 moves the anchor off-screen.",
    type: "number",
    min: -200,
    max: 200,
    step: 1,
  },
  {
    key: "walqt.transition_origin_y_percent",
    label: "Grow / outer origin Y (%)",
    description:
      "Vertical origin (0 = top, 100 = bottom). Negative or >100 moves the anchor off-screen.",
    type: "number",
    min: -200,
    max: 200,
    step: 1,
  },
  {
    key: "walqt.transition_wave_amplitude_percent",
    label: "Wave amplitude (%)",
    description: "Wave edge displacement strength for the wave transition.",
    type: "number",
    min: 0,
    max: 50,
    step: 0.5,
  },
  {
    key: "walqt.transition_wave_frequency",
    label: "Wave frequency",
    description: "Number of wave cycles along the wipe axis.",
    type: "number",
    min: 0.5,
    max: 20,
    step: 0.5,
  },
];

const walQtImageFields: SettingField[] = [
  {
    key: "walqt.image_fit_mode",
    label: "Image fit mode",
    description: "CSS object-fit mode for image wallpapers.",
    type: "select",
    options: [
      { value: "fill", label: "Fill (stretch)" },
      { value: "contain", label: "Contain (letterbox)" },
      { value: "cover", label: "Cover (crop to fill)" },
      { value: "none", label: "None (no scaling)" },
      { value: "scale-down", label: "Scale-down (none or contain)" },
    ],
  },
  {
    key: "walqt.image_rendering",
    label: "Image rendering",
    description: "CSS image-rendering hint for image wallpapers.",
    type: "select",
    options: [
      { value: "auto", label: "Auto" },
      { value: "smooth", label: "Smooth" },
      { value: "high-quality", label: "High quality" },
      { value: "crisp-edges", label: "Crisp edges" },
      { value: "pixelated", label: "Pixelated" },
    ],
  },
  {
    key: "walqt.fill_color",
    label: "Fill color",
    description:
      "Padding color when the image does not fully cover the monitor (e.g. Contain / None / Scale-down). RRGGBB or RRGGBBAA hex, no leading '#'. Mirrors awww's --fill-color.",
    type: "text",
    placeholder: "000000ff",
  },
];

const walQtParallaxFields: SettingField[] = [
  {
    key: "walqt.parallax_enabled",
    label: "Enable parallax",
    description:
      "Syncs parallax to wal-qt (POST /wallpaper/parallax: zoom, step, animation, easing, reset). The compositor driver sends one parallax-move per workspace change; offsets accumulate and wal-qt elastic-wraps past ±0.5.",
    type: "checkbox",
  },
  {
    key: "walqt.parallax_compositor_driver",
    label: "Compositor parallax driver",
    description:
      "Hyprland/Sway: follow workspace focus and POST /wallpaper/parallax-move (direction only; amount uses Parallax step below). “Off” disables; “Auto” picks Hyprland or Sway from the session.",
    type: "select",
    options: [
      { value: "auto", label: "Auto" },
      { value: "off", label: "Off" },
      { value: "hyprland", label: "Hyprland" },
      { value: "sway", label: "Sway" },
    ],
  },
  {
    key: "walqt.parallax_workspace_chunk_size",
    label: "Workspace ID ring (chunk size)",
    description:
      "Hyprland/Sway only: when deciding left vs right (or up vs down), workspace IDs are treated as wrapping on a ring of this many steps—shortest path wins (e.g. set close to your number of workspaces if IDs wrap).",
    type: "number",
    min: 1,
    max: 64,
    step: 1,
  },
  {
    key: "walqt.parallax_step_percent",
    label: "Parallax step (%)",
    description:
      "Per parallax-move: how much normalized offset to add in wal-qt (sent in /wallpaper/parallax as step_percent; each compositor workspace switch triggers one move).",
    type: "number",
    min: 1,
    max: 50,
    step: 1,
  },
  {
    key: "walqt.parallax_direction",
    label: "Workspace parallax axis",
    description:
      "Hyprland/Sway: map workspace transitions to horizontal pan (left/right) or vertical (up/down). Per-wallpaper waypaper.json can override with parallax_direction.",
    type: "select",
    options: [
      { value: "horizontal", label: "Horizontal" },
      { value: "vertical", label: "Vertical" },
    ],
  },
  {
    key: "walqt.parallax_zoom",
    label: "Parallax zoom (%)",
    description:
      "Scale factor in /wallpaper/parallax (100% = 1.0; higher values zoom in so small offset steps show as visible pan).",
    type: "number",
    min: 100,
    max: 200,
    step: 1,
  },
  {
    key: "walqt.parallax_animation_ms",
    label: "Parallax animation (ms)",
    description:
      "animation_ms in /wallpaper/parallax: transition duration when offsets update (wallpaper:parallax in the webview).",
    type: "number",
    min: 16,
    max: 5000,
    step: 1,
  },
  {
    key: "walqt.parallax_reset_ms",
    label: "Parallax reset (ms)",
    description:
      "reset_ms in /wallpaper/parallax: duration when parallax is disabled or wal-qt elastic-snaps offset to center.",
    type: "number",
    min: 16,
    max: 10000,
    step: 1,
  },
  {
    key: "walqt.parallax_easing",
    label: "Parallax easing",
    description: "Cubic-bezier control points as x1,y1,x2,y2 for parallax transitions.",
    type: "text",
    placeholder: "0.215,0.610,0.355,1.000",
  },
];

const walQtVideoFields: SettingField[] = [
  {
    key: "walqt.video_audio_default",
    label: "Default Video Audio",
    description: "Enable audio by default for video wallpapers",
    type: "checkbox",
  },
  {
    key: "walqt.allow_network_wallpapers",
    label: "Allow network for HTML wallpapers",
    description:
      "Global gate for outbound fetch/XHR/WebSocket on HTML wallpapers (WebKit relaxes policy when allowed). Per-wallpaper `capabilities.network` in waypaper.json must also be enabled. Applied immediately via wal-qt (webview reload).",
    type: "checkbox",
  },
];

const walQtAdvancedFields: SettingField[] = [
  {
    key: "walqt.socket_path",
    label: "Socket Path",
    description: "Unix socket path for wal-qt control API",
    type: "text",
  },
  {
    key: "walqt.connect_timeout_ms",
    label: "Connect Timeout (ms)",
    description: "Timeout for connection checks",
    type: "number",
    min: 50,
    max: 30000,
    step: 50,
  },
  {
    key: "walqt.request_timeout_ms",
    label: "Request Timeout (ms)",
    description: "Timeout for API requests",
    type: "number",
    min: 50,
    max: 60000,
    step: 50,
  },
];

export const BACKEND_FIELD_GROUPS: Record<string, SettingFieldGroup[]> = {
  awww: [
    { title: "Image Display", fields: awwwDisplayFields },
    { title: "Transitions", fields: awwwTransitionFields },
    { title: "Daemon", fields: awwwDaemonFields },
  ],
  feh: [{ title: "Image Display", fields: fehDisplayFields }],
  hyprpaper: [
    { title: "Image Display", fields: hyprpaperDisplayFields },
    { title: "Advanced", fields: hyprpaperAdvancedFields },
  ],
  mpvpaper: [{ title: "Video (Wayland)", fields: mpvpaperFields }],
  swaybg: [{ title: "Image Display", fields: swaybgDisplayFields }],
  "wal-qt": [
    { title: "Image Display", fields: walQtImageFields },
    { title: "Transitions", fields: walQtTransitionFields },
    { title: "Parallax", fields: walQtParallaxFields },
    { title: "Video", fields: walQtVideoFields },
    { title: "Advanced", fields: walQtAdvancedFields },
  ],
};

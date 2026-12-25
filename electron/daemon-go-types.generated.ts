// Generated from the Go structs by daemon/cmd/gentypes. Do not edit.

export interface DaemonError {
  error: string;
  code: number;
  details?: string;
  error_code?: string;
  meta?: Record<string, unknown>;
}

export interface HealthResponse {
  status: string;
  backend_ready: boolean;
}

export interface DaemonInfo {
  version: string;
  pid: number;
  hostname: string;
  uptime: string;
  go_version: string;
  os: string;
  arch: string;
}

export type DaemonEventType =
  | "processing_started"
  | "image_processed"
  | "image_error"
  | "processing_complete"
  | "processing_cancelled"
  | "playlist_started"
  | "playlist_stopped"
  | "playlist_paused"
  | "playlist_resumed"
  | "playlist_image_changed"
  | "wallpaper_changed"
  | "wallpaper_apply_failed"
  | "monitor_connected"
  | "monitor_disconnected"
  | "config_changed"
  | "themes_changed"
  | "gallery_changed"
  | "backend_unavailable"
  | "wallpaper_restore_failed"
  | "playlist_skipped_incompatible"
  | "playlist_no_compatible_item";

export interface Pagination {
  page: number;
  per_page: number;
  total_items: number;
  total_pages: number;
}

export interface Image {
  id: number;
  name: string;
  path: string;
  media_type: string;
  duration: number;
  width: number;
  height: number;
  format: string;
  file_size: number;
  checksum: string;
  tags: Array<string>;
  colors: Array<string>;
  imported_at: string;
  source_path: string;
  thumbnails: Record<string, string>;
  preview_path: string;
  web_meta?: WebMeta;
  wallpaper_config_overrides?: Record<string, unknown>;
  folder_id: number | null;
}

export interface WebMeta {
  package_root: string;
  manifest_path: string;
  entry_path: string;
  title: string;
  description: string;
  author: string;
  capabilities: WebCapabilities;
  wallpaper_config?: Record<
    string,
    { type: string; default?: unknown; label?: string; min?: number; max?: number; step?: number }
  >;
}

export interface WebCapabilities {
  network: boolean;
  keyboard: boolean;
  audio_reactive: boolean;
  parallax_aware: boolean;
  pointer_interactive: boolean;
}

export interface Folder {
  id: number;
  name: string;
  parent_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface ImportImagesRequest {
  paths: Array<string>;
  folder_id?: number;
}

export interface ImportImagesResponse {
  status: string;
  total: number;
  batch_id: string;
}

export interface ImportWebWallpaperRequest {
  path: string;
  folder_id?: number;
}

export interface CancelImportResponse {
  status: string;
  batch_id: string;
}

export interface DeleteImagesRequest {
  ids: Array<number>;
}

export interface DeleteImagesResponse {
  deleted: number;
}

export interface TagsResponse {
  tags: Array<string>;
}

export interface FolderListResponse {
  data: Array<Folder>;
}

export interface FolderPathResponse {
  data: Array<Folder>;
}

export interface CreateFolderRequest {
  name: string;
  parent_id?: number;
}

export interface DeleteFolderResponse {
  deleted: boolean;
  mode: string;
}

export interface MoveImagesRequest {
  image_ids: Array<number>;
  folder_id: number | null;
}

export interface MoveImagesResponse {
  moved: number;
}

export interface Playlist {
  id: number;
  name: string;
  created_at: string;
  updated_at: string;
  configuration: PlaylistConfiguration;
  images: Array<PlaylistImage>;
  playback?: PlaylistPlayback;
}

export interface PlaylistConfiguration {
  type: "timer" | "manual" | "time_of_day" | "day_of_week";
  interval: number;
  order: "ordered" | "random" | "";
  always_start_on_first_image: boolean;
}

export interface PlaylistImage {
  image_id: number;
  media_type?: string;
  time: number | null;
}

export interface PlaylistPlayback {
  was_running: boolean;
  current_index: number;
  paused: boolean;
  monitors: Array<string>;
  extend: boolean;
  timer_indices?: Array<number>;
}

export interface ActivePlaylistInstance {
  playlist_id: number;
  playlist_name: string;
  playlist_type: PlaylistConfiguration["type"];
  current_index: number;
  current_image_id: number;
  total_images: number;
  paused: boolean;
  started_at: string;
  next_change_at: string | null;
  slot_started_at: string | null;
  monitors: Array<string>;
  applied_to: Array<string>;
  extend: boolean;
}

export interface StartPlaylistRequest {
  monitors: Array<string>;
  extend: boolean;
}

export interface Monitor {
  name: string;
  description?: string;
  make?: string;
  model?: string;
  serial?: string;
  width: number;
  height: number;
  physical_width?: number;
  physical_height?: number;
  x: number;
  y: number;
  scale: number;
  refresh_rate: number;
  transform: number;
  enabled: boolean;
  adaptive_sync?: boolean;
}

export type MonitorMode = "individual" | "clone" | "extend";

export interface SetWallpaperRequest {
  image_id?: number;
  path?: string;
  monitor: string;
  monitors?: Array<string>;
  mode: MonitorMode;
}

export interface SetWallpaperResponse {
  status: string;
  image_id: number;
  monitor: string;
  mode: MonitorMode;
}

export interface WallpaperCurrent {
  backend: string;
  image_id: number;
  image_name: string;
  image_path: string;
  mode: string;
  monitors: Array<WallpaperCurrentSlot>;
  set_at: string;
}

export interface WallpaperCurrentSlot {
  monitor_name: string;
  image_id: number;
  image_name: string;
  image_path: string;
  set_at: string;
}

export interface ImageHistoryEntry {
  id: number;
  image_id: number;
  image_name: string;
  monitors: Array<string>;
  mode: MonitorMode;
  set_at: string;
  source: ImageHistorySource;
  backend: string;
}

export interface ImageHistorySource {
  type: "manual" | "random" | "playlist" | "history" | "restore";
  playlist_id?: number;
  playlist_name?: string;
  history_id?: number;
}

export interface ClearHistoryResponse {
  status: string;
}

export interface ActivateBackendResponse {
  status: string;
  backend: string;
}

export interface BackendInfo {
  name: string;
  available: boolean;
  active: boolean;
  capabilities: BackendCapabilities;
}

export interface BackendCapabilities {
  content_kinds: Array<ContentKind>;
}

export type ContentKind = "static_image" | "gif" | "video" | "web_wallpaper";

export interface UnifiedConfig {
  app: AppConfig;
  daemon: DaemonConfig;
  backend: BackendSection;
  monitors: MonitorsConfig;
  wallhaven: WallhavenConfig;
}

export interface AppConfig {
  kill_daemon_on_exit: boolean;
  notifications: boolean;
  start_minimized: boolean;
  minimize_instead_of_close: boolean;
  show_monitor_modal_on_start: boolean;
  startup_intro: boolean;
  images_per_page: number;
  theme: string;
  font_preset: string;
  font_family_body: string;
  font_family_display: string;
  font_family_mono: string;
  image_history_limit: number;
}

export interface DaemonConfig {
  images_dir: string;
  thumbnails_dir: string;
  database_dir: string;
  socket_path: string;
  log_level: "debug" | "info" | "warn" | "error";
  log_file: string;
  log_max_size_mb: number;
  log_max_backups: number;
  compositor: "auto" | "wayland" | "x11";
}

export interface BackendSection {
  type: string;
  selection_mode: "fixed" | "auto";
  auto_priorities: AutoPriorities;
}

export interface AutoPriorities {
  image: Array<string>;
  video: Array<string>;
  web: Array<string>;
}

export interface MonitorsConfig {
  selected_monitors: Array<string>;
  image_set_type: MonitorMode;
}

export interface WallhavenConfig {
  api_key: string;
  enabled: boolean;
  scroll_mode: "paginated" | "infinite";
  blur_nsfw_thumbnails: boolean;
}

export interface AwwwConfig {
  transition_type:
    | "none"
    | "simple"
    | "fade"
    | "left"
    | "right"
    | "top"
    | "bottom"
    | "wipe"
    | "wave"
    | "grow"
    | "center"
    | "any"
    | "outer"
    | "random";
  transition_step: number;
  transition_duration: number;
  transition_fps: number;
  transition_angle: number;
  transition_pos:
    | "center"
    | "top"
    | "bottom"
    | "left"
    | "right"
    | "top-left"
    | "top-right"
    | "bottom-left"
    | "bottom-right";
  transition_bezier: string;
  transition_wave: string;
  resize: "crop" | "fit" | "no" | "stretch";
  fill_color: string;
  filter_type: "Lanczos3" | "Bilinear" | "CatmullRom" | "Mitchell" | "Nearest";
  invert_y: boolean;
  daemon_format: string;
}

export interface FehConfig {
  mode: "fill" | "scale" | "tile" | "center" | "max";
}

export interface HyprpaperConfig {
  fit_mode: "cover" | "contain" | "tile" | "fill";
  config_path: string;
}

export interface MpvpaperConfig {
  mpv_options: string;
  verbose: number;
  auto_pause: boolean;
  auto_stop: boolean;
  layer: string;
  slideshow_secs: number;
}

export interface SwaybgConfig {
  fit_mode: "stretch" | "fit" | "fill" | "center" | "tile";
}

export interface WalQtConfig {
  socket_path: string;
  connect_timeout_ms: number;
  request_timeout_ms: number;
  load_timeout_ms: number;
  transition: string;
  duration_ms: number;
  transition_bezier: string;
  transition_angle_deg: number;
  transition_origin_x_percent: number;
  transition_origin_y_percent: number;
  transition_wave_amplitude_percent: number;
  transition_wave_frequency: number;
  parallax_enabled: boolean;
  parallax_zoom: number;
  parallax_step_percent: number;
  parallax_workspace_chunk_size: number;
  parallax_animation_ms: number;
  parallax_reset_ms: number;
  parallax_easing: string;
  parallax_compositor_driver: string;
  parallax_direction: string;
  image_fit_mode: string;
  image_rendering: string;
  video_audio_default: boolean;
  allow_network_wallpapers: boolean;
  env: Array<string>;
}

export interface UserTheme {
  name: string;
  displayName: string;
  category: "light" | "dark";
  source: "user";
  sourceUrl?: string;
  palette?: Record<string, string>;
  tokens?: Record<string, string>;
}

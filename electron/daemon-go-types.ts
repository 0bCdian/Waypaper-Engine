// Go Daemon HTTP API Type Definitions

export * from "./daemon-go-types.generated";

import type {
  AwwwConfig,
  BackendSection as DaemonBackendSection,
  DaemonEventType,
  FehConfig,
  HyprpaperConfig,
  Image,
  ImageHistorySource,
  MonitorMode,
  MpvpaperConfig,
  Pagination,
  PlaylistConfiguration,
  PlaylistImage,
  SwaybgConfig,
  UnifiedConfig as DaemonUnifiedConfig,
  WalQtConfig,
  WebCapabilities,
  WebMeta,
} from "./daemon-go-types.generated";

export type ImageHistorySourceType = ImageHistorySource["type"];
export type PlaylistType = PlaylistConfiguration["type"];
export type WebWallpaperConfigProp = NonNullable<WebMeta["wallpaper_config"]>[string];

/** What the app sends: omitted timer settings come back from the daemon as "" and 0. */
export type PlaylistConfigurationInput = Pick<
  PlaylistConfiguration,
  "type" | "always_start_on_first_image"
> &
  Partial<PlaylistConfiguration>;
export type PlaylistImageInput = Pick<PlaylistImage, "image_id"> & Partial<PlaylistImage>;

/** The daemon merges each backend's own settings into this section at runtime. */
export interface BackendSection extends DaemonBackendSection {
  awww?: AwwwConfig;
  feh?: FehConfig;
  hyprpaper?: HyprpaperConfig;
  mpvpaper?: MpvpaperConfig;
  swaybg?: SwaybgConfig;
  "wal-qt"?: WalQtConfig;
}

export interface UnifiedConfig extends DaemonUnifiedConfig {
  backend: BackendSection;
}

export type EventType =
  | DaemonEventType
  // Electron-only, not from daemon SSE
  | "sse_disconnected"
  | "sse_reconnected"
  | "system_resumed";

export interface PaginatedResponse<T> {
  data: T[];
  pagination: Pagination;
}

// ============================================================================
// IMAGE QUERY PARAMS
// ============================================================================

export interface ImageQueryParams {
  page?: number;
  per_page?: number;
  sort_by?: "name" | "imported_at" | "file_size" | "hue";
  sort_order?: "asc" | "desc";
  media_type?: "image" | "video" | "gif" | "web";
  search?: string;
  tags?: string;
  colors?: string;
  /** Comma-separated `#hex~maxDeltaE` (CIE76 vs stored palette). */
  colors_near?: string;
  /** Gallery images whose palette is within ΔE of this image's palette (CIE76 min pairwise). */
  palette_similar_to?: number;
  /** Inclusive max ΔE vs reference palette; omit to use daemon default (18). */
  palette_max_delta_e?: number;
  /** Hue group filter: 0-11 (30° buckets, red-centered) or 99 (neutral). */
  hue_group?: number;
  folder_id?: number | "root";
}

export interface CreateFolderRequest {
  name: string;
  parent_id?: number | null;
}

export interface UpdateFolderRequest {
  name?: string;
  parent_id?: number | null;
}

export interface MoveImagesRequest {
  image_ids: number[];
  folder_id: number | null;
}

// ============================================================================
// EVENT PAYLOADS
// ============================================================================

export interface ProcessingStartedPayload {
  batch_id: string;
  total: number;
}

export interface ImageProcessedPayload {
  batch_id: string;
  image: Image;
  current: number;
  total: number;
  elapsed_ms: number;
}

export interface ImageErrorPayload {
  batch_id: string;
  path: string;
  error: string;
  elapsed_ms: number;
}

export interface ProcessingCompletePayload {
  batch_id: string;
  total: number;
  succeeded: number;
  failed: number;
  elapsed_ms: number;
}

export interface ProcessingCancelledPayload {
  batch_id: string;
  total: number;
  succeeded: number;
  failed: number;
  elapsed_ms: number;
}

export interface WallpaperChangedPayload {
  image_id: number;
  /** Gallery wallpaper kind: static/animated as `image`, or `web` / `video`. */
  media_type: "image" | "web" | "video";
  /** Absolute path to the gallery file for this image. */
  path: string;
  /** Dominant colors when present (e.g. extracted for still images). */
  colors?: string[];
  /** User tags on the gallery image (empty array if none). */
  tags: string[];
  monitors: string[];
  mode: MonitorMode;
  source: ImageHistorySourceType;
  backend: string;
}

export interface PlaylistEventPayload {
  playlist_id: number;
  monitor: string;
}

export interface PlaylistImageChangedPayload {
  playlist_id: number;
  image_id: number;
  monitor: string;
}

export interface MonitorEventPayload {
  name: string;
}

export interface ConfigChangedPayload {
  sections: string[];
}

export type GalleryDomain = "images" | "folders" | "playlists" | "history";

export interface GalleryChangedPayload {
  domain: GalleryDomain;
}

// ============================================================================
// REQUEST/RESPONSE TYPES
// ============================================================================

export interface SetWallpaperRequest {
  image_id: number;
  monitor?: string;
  monitors?: string[];
  mode?: MonitorMode;
}

export interface StartPlaylistRequest {
  monitors?: string[];
  extend?: boolean;
}

export interface CreatePlaylistRequest {
  name: string;
  configuration: PlaylistConfigurationInput;
  images: PlaylistImageInput[];
}

export interface UpdatePlaylistRequest {
  name?: string;
  configuration?: Partial<PlaylistConfiguration>;
  images?: PlaylistImageInput[];
}

export interface UpdateImageRequest {
  name?: string;
  tags?: string[];
  colors?: string[];
  is_selected?: boolean;
  wallpaper_config_overrides?: Record<string, unknown>;
  /** Partial merge into web_meta.capabilities; synced to waypaper.json `capabilities` by the daemon. */
  web_capabilities?: Partial<WebCapabilities>;
}

export interface ImportImagesRequest {
  paths: string[];
  folder_id?: number | null;
}

export interface ImportWebWallpaperRequest {
  path: string;
  folder_id?: number | null;
}

export interface VideoLoopExportRequest {
  in_seconds: number;
  out_seconds: number;
  preset: "webm_vp9" | "mp4_h264" | string;
  action: "replace" | "import_new" | string;
  folder_id?: number | null;
  /** Midpoint split + FFmpeg xfade (output slightly shorter than span); falls back to plain trim if unsupported. */
  blend_halves?: boolean;
}

export interface VideoLoopExportResult {
  action: string;
  image_id: number;
  path: string;
}

export interface ExtractVideoPaletteRequest {
  time_seconds: number;
}

export interface DeleteImagesRequest {
  ids: number[];
}

export interface SelectAllImagesRequest {
  selected: boolean;
}

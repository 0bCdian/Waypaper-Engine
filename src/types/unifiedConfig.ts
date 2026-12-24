// Unified configuration types matching the new Go daemon HTTP API
export type {
  AppConfig,
  AwwwConfig,
  BackendSection,
  DaemonConfig,
  MonitorsConfig,
  UnifiedConfig,
  WallhavenConfig,
} from "../../electron/daemon-go-types";

// Configuration section types for form handling
export type ConfigSection = "app" | "daemon" | "backend" | "monitors" | "wallhaven";

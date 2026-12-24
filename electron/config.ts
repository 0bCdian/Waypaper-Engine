import { readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, normalize } from "node:path";
import toml from "toml";
import type { AppConfig } from "./daemon-go-types";

const APP_NAME = "waypaper-engine";

interface ConfigFile {
  app?: Partial<AppConfig>;
  daemon?: { socket_path?: string };
  electron?: { log_level?: string; log_file?: string; log_max_size_mb?: number };
}

export function readConfig(): ConfigFile {
  const configHome = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  const path = process.env.WAYPAPER_CONFIG || join(configHome, APP_NAME, "config.toml");
  try {
    return toml.parse(readFileSync(path, "utf-8")) as ConfigFile;
  } catch (error) {
    // No file is a first run. The logger reads this file, so it can't report a broken one.
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      console.error(`Failed to load ${path}, using defaults:`, error);
    }
    return {};
  }
}

// Path rules here must match daemon/internal/system/paths.go, or the app misses the daemon.
function expandPath(path: string): string {
  const fromHome = path === "~" || path.startsWith("~/") ? join(homedir(), path.slice(1)) : path;
  return normalize(
    fromHome.replace(
      /\$(?:\{(\w+)\}|(\w+))/g,
      (_, braced: string | undefined, bare: string) => process.env[braced ?? bare] ?? "",
    ),
  );
}

export function socketPath(): string {
  if (process.env.WAYPAPER_SOCKET) return process.env.WAYPAPER_SOCKET;
  const configured = readConfig().daemon?.socket_path;
  if (configured) return expandPath(configured);
  const runtimeDir =
    process.env.XDG_RUNTIME_DIR || join(tmpdir(), `${APP_NAME}-${process.getuid?.() ?? 0}`);
  return join(runtimeDir, `${APP_NAME}.sock`);
}

export function daemonPath(): string {
  return process.env.NODE_ENV === "development"
    ? join(process.cwd(), "daemon", "build", "waypaper-daemon")
    : join(process.resourcesPath, "waypaper-daemon");
}

export function logSettings() {
  const section = readConfig().electron;
  const defaultFile = join(homedir(), ".local", "share", APP_NAME, "electron.log");
  return {
    level: section?.log_level || "info",
    file: expandPath(section?.log_file || defaultFile),
    maxSizeMb: section?.log_max_size_mb || 10,
  };
}

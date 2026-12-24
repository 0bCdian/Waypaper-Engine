/**
 * Unified Settings Store for Waypaper Engine
 *
 * Single source of truth for all configuration settings.
 * Syncs with the daemon via HTTP API and listens for SSE config_changed events.
 */

import { create } from "zustand";
import { devtools } from "zustand/middleware";
import type { UnifiedConfig, ConfigSection } from "@/types/unifiedConfig";
import { logger } from "../utils/logger";
import {
  SETTINGS_SECTION_ORDER,
  sectionsMatchingSettingsSearchQuery,
} from "../utils/settingsSearchIndex";
import { daemonClient } from "@/client";

interface SettingsStoreState {
  config: UnifiedConfig | null;
  isLoading: boolean;
  errors: Array<{ section: ConfigSection; key: string; message: string }>;
  searchTerm: string;
  filteredSections: ConfigSection[];
  /** When set, BackendSettingsSection switches to this inner tab once then clears. */
  pendingBackendSettingsTab: string | null;
  searchTarget: string | null;
}

interface SettingsStoreActions {
  loadConfig: () => Promise<void>;
  /** Save a config section to the daemon. Used by settings page components. */
  saveConfigSection: (section: ConfigSection, data: Record<string, unknown>) => Promise<void>;
  /** PATCH /config/backends/{name} with a flat backend config fragment. */
  saveBackendPatch: (backendName: string, patch: Record<string, unknown>) => Promise<void>;
  /** Resets app, daemon, monitors, wallhaven, and every backend subsection to daemon built-ins. */
  resetAllSettingsToDaemonDefaults: () => Promise<void>;
  /** Restores `[backend.{name}]` only; keeps global sections and other backends untouched. */
  resetBackendSettingsToDaemonDefaults: (backendName: string) => Promise<void>;
  setSearchTerm: (term: string) => void;
  clearSearch: () => void;
  setPendingBackendSettingsTab: (tab: string | null) => void;
  clearPendingBackendSettingsTab: () => void;
  setSearchTarget: (key: string | null) => void;
  handleConfigChange: () => void;
  clearErrors: () => void;
}

type SettingsStore = SettingsStoreState & SettingsStoreActions;

const defaultConfig: UnifiedConfig = {
  app: {
    kill_daemon_on_exit: false,
    notifications: true,
    start_minimized: false,
    minimize_instead_of_close: false,
    show_monitor_modal_on_start: true,
    startup_intro: true,
    images_per_page: 50,
    theme: "kolision-raw",
    font_preset: "bundled",
    font_family_body: "",
    font_family_display: "",
    font_family_mono: "",
    image_history_limit: 100,
  },
  daemon: {
    images_dir: "~/.local/share/waypaper-engine/images",
    thumbnails_dir: "~/.cache/waypaper-engine/thumbnails",
    database_dir: "~/.local/share/waypaper-engine/db",
    socket_path: "/run/user/1000/waypaper-engine.sock",
    log_level: "info",
    log_file: "~/.local/share/waypaper-engine/daemon.log",
    log_max_size_mb: 10,
    log_max_backups: 3,
    compositor: "auto",
  },
  backend: {
    type: "awww",
    selection_mode: "fixed",
    auto_priorities: {
      image: ["awww", "hyprpaper", "swaybg", "feh", "wal-qt"],
      video: ["mpvpaper", "wal-qt"],
      web: ["wal-qt"],
    },
  },
  monitors: {
    selected_monitors: [],
    image_set_type: "individual",
  },
  wallhaven: {
    api_key: "",
    enabled: false,
    scroll_mode: "paginated",
    blur_nsfw_thumbnails: true,
  },
};

/**
 * Coordinates config reloads triggered by config_changed: one reload in flight, at most one
 * queued, and none while a local save is pending (its optimistic state would flicker back).
 */
const reloads = {
  pendingSaves: 0,
  running: false,
  queued: false,
};

function requestReload(): void {
  reloads.queued = true;
  void drainReloads();
}

async function drainReloads(): Promise<void> {
  if (reloads.running || reloads.pendingSaves > 0 || !reloads.queued) return;
  reloads.queued = false;
  reloads.running = true;
  try {
    await useSettingsStore.getState().loadConfig();
  } finally {
    reloads.running = false;
    void drainReloads();
  }
}

async function trackSave<T>(save: () => Promise<T>): Promise<T> {
  reloads.pendingSaves++;
  try {
    return await save();
  } finally {
    reloads.pendingSaves--;
    void drainReloads();
  }
}

/** Reuses each section object whose content is unchanged, so section selectors only fire on real changes. */
function keepUnchangedSections(prev: UnifiedConfig, next: UnifiedConfig): UnifiedConfig {
  let changed = false;
  const out = { ...next };
  for (const key of Object.keys(next) as (keyof UnifiedConfig)[]) {
    if (JSON.stringify(prev[key]) === JSON.stringify(next[key])) {
      (out as Record<string, unknown>)[key] = prev[key];
    } else {
      changed = true;
    }
  }
  return changed ? out : prev;
}

function mergeSection(
  config: UnifiedConfig,
  section: ConfigSection,
  data: Record<string, unknown>,
): UnifiedConfig {
  return { ...config, [section]: { ...config[section], ...data } };
}

export const useSettingsStore = create<SettingsStore>()(
  devtools(
    (set, get) => ({
      config: null,
      isLoading: false,
      errors: [],
      searchTerm: "",
      filteredSections: SETTINGS_SECTION_ORDER,
      pendingBackendSettingsTab: null,
      searchTarget: null,

      loadConfig: async () => {
        const existing = get().config;
        // Only show the loading spinner on the very first load (config is null).
        // Subsequent reloads (e.g. from SSE file-change events) keep the
        // existing config visible so the page doesn't flash.
        set({ isLoading: !existing, errors: [] });

        try {
          const incoming = await daemonClient.getConfig();
          set({
            config: existing ? keepUnchangedSections(existing, incoming) : incoming,
            isLoading: false,
          });
        } catch (error) {
          logger.error("SettingsStore: Failed to load config:", error);
          set({
            config: existing ?? defaultConfig,
            isLoading: false,
            errors: [
              {
                section: "app",
                key: "load",
                message: "Failed to load configuration",
              },
            ],
          });
        }
      },

      saveConfigSection: (section: ConfigSection, data: Record<string, unknown>) =>
        trackSave(async () => {
          const currentConfig = get().config;
          if (!currentConfig) return;

          const newConfig = mergeSection(currentConfig, section, data);
          set({ config: newConfig, errors: [] });

          try {
            if (section !== "backend") {
              const body = await daemonClient.updateConfigSection(section, data);
              if (body && Object.keys(body).length > 0) {
                // Skips a full reload, which theme swaps would feel.
                set({
                  config: mergeSection(get().config!, section, body as Record<string, unknown>),
                });
                return;
              }
            } else if ("type" in data && Object.keys(data).length === 1) {
              await daemonClient.activateBackend(data.type as string);
            } else {
              await daemonClient.updateConfig({
                backend: data,
              } as unknown as Partial<UnifiedConfig>);
              if (data.selection_mode === "fixed" && newConfig.backend.type) {
                await daemonClient.activateBackend(newConfig.backend.type);
              }
            }
            // Shows what the daemon persisted: a failed activation rolls back there.
            await get().loadConfig();
          } catch (error) {
            logger.error("SettingsStore: Failed to update config:", error);
            set({
              config: currentConfig,
              errors: [
                {
                  section,
                  key: "save",
                  message: `Failed to save ${section} config`,
                },
              ],
            });
          }
        }),

      saveBackendPatch: (backendName: string, patch: Record<string, unknown>) =>
        trackSave(async () => {
          const currentConfig = get().config;
          if (!currentConfig) return;

          const backend = currentConfig.backend as unknown as Record<string, unknown>;
          const newConfig = {
            ...currentConfig,
            backend: {
              ...backend,
              [backendName]: { ...(backend[backendName] as object | undefined), ...patch },
            },
          } as unknown as UnifiedConfig;
          const patchKeys = Object.keys(patch);
          const errorKey =
            patchKeys.length === 1 ? `${backendName}:${patchKeys[0]}` : `${backendName}:save`;

          set({ config: newConfig, errors: [] });

          try {
            await daemonClient.updateBackendConfig(backendName, patch);
          } catch (error) {
            logger.error("SettingsStore: Failed to update backend config:", error);
            set({
              config: currentConfig,
              errors: [
                {
                  section: "backend",
                  key: errorKey,
                  message: `Failed to save ${backendName} settings`,
                },
              ],
            });
          }
        }),

      resetAllSettingsToDaemonDefaults: () =>
        trackSave(async () => {
          set({ isLoading: true, errors: [] });
          try {
            await daemonClient.resetAllConfig();
            await get().loadConfig();
            set({ isLoading: false });
          } catch (error) {
            logger.error("SettingsStore: Failed to factory-reset config:", error);
            set({
              isLoading: false,
              errors: [
                {
                  section: "app",
                  key: "reset_all",
                  message: "Failed to restore default settings",
                },
              ],
            });
          }
        }),

      resetBackendSettingsToDaemonDefaults: (backendName: string) =>
        trackSave(async () => {
          set({ errors: [] });
          try {
            await daemonClient.resetBackendConfig(backendName);
            await get().loadConfig();
          } catch (error) {
            logger.error("SettingsStore: Failed to reset backend config:", error);
            set({
              errors: [
                {
                  section: "backend",
                  key: `${backendName}:reset_defaults`,
                  message: `Failed to restore defaults for ${backendName}`,
                },
              ],
            });
          }
        }),

      setSearchTerm: (term: string) => {
        set({ searchTerm: term });

        if (term.trim() === "") {
          set({
            filteredSections: SETTINGS_SECTION_ORDER,
          });
          return;
        }

        const tokens = term.trim().toLowerCase().split(/\s+/).filter(Boolean);

        const indexMatched = new Set(sectionsMatchingSettingsSearchQuery(term));

        const config = get().config;
        const fromConfig = new Set<ConfigSection>();

        if (config && tokens.length > 0) {
          Object.entries(config).forEach(([sectionKey, sectionData]) => {
            const section = sectionKey as ConfigSection;
            if (typeof sectionData !== "object" || sectionData === null) return;
            const matches = tokens.every((token) =>
              Object.entries(sectionData).some(
                ([key, value]) =>
                  key.toLowerCase().includes(token) || String(value).toLowerCase().includes(token),
              ),
            );
            if (matches) fromConfig.add(section);
          });
        }

        const merged = SETTINGS_SECTION_ORDER.filter(
          (s) => fromConfig.has(s) || indexMatched.has(s),
        );
        set({ filteredSections: merged });
      },

      clearSearch: () => {
        set({
          searchTerm: "",
          filteredSections: SETTINGS_SECTION_ORDER,
        });
      },

      setPendingBackendSettingsTab: (tab: string | null) => {
        set({ pendingBackendSettingsTab: tab });
      },

      clearPendingBackendSettingsTab: () => {
        set({ pendingBackendSettingsTab: null });
      },

      setSearchTarget: (key: string | null) => {
        set({ searchTarget: key });
      },

      handleConfigChange: () => {
        requestReload();
      },

      clearErrors: () => {
        set({ errors: [] });
      },
    }),
    { name: "settings-store" },
  ),
);

let _disposeConfigChanged: (() => void) | undefined;

function initConfigListener() {
  _disposeConfigChanged?.();
  if (typeof window !== "undefined") {
    _disposeConfigChanged = daemonClient.on("config_changed", () => {
      useSettingsStore.getState().handleConfigChange();
    });
  }
}

initConfigListener();

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    _disposeConfigChanged?.();
  });
}

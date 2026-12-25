import { create } from "zustand";
import type { Monitor, MonitorMode } from "../../electron/daemon-go-types";
import { logger } from "../utils/logger";
import { daemonClient } from "@/client";
import { useSettingsStore } from "./settingsStore";
import type { UnifiedConfig } from "@/types/unifiedConfig";

export interface MonitorSelection {
  selectedMonitors: string[];
  mode: MonitorMode;
}

interface MonitorStore {
  monitorSelection: MonitorSelection;
  monitorsList: Monitor[];
  setMonitorSelection: (value: MonitorSelection) => void;
  reQueryMonitors: () => Promise<void>;
}

const STORAGE_KEY = "waypaper-monitor-selection";

function loadPersistedSelection(): MonitorSelection {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { selectedMonitors: [], mode: "individual" };
    const parsed = JSON.parse(raw) as MonitorSelection;
    return {
      selectedMonitors: Array.isArray(parsed.selectedMonitors) ? parsed.selectedMonitors : [],
      mode: parsed.mode ?? "individual",
    };
  } catch {
    return { selectedMonitors: [], mode: "individual" };
  }
}

function persistSelection(sel: MonitorSelection) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sel));
  } catch {
    /* ignore */
  }
}

const initialSelection: MonitorSelection = loadPersistedSelection();

export const useMonitorStore = create<MonitorStore>()((set) => ({
  monitorSelection: initialSelection,
  monitorsList: [],

  async setMonitorSelection(value) {
    set({ monitorSelection: value });
    persistSelection(value);

    try {
      await daemonClient.updateConfig({
        monitors: {
          selected_monitors: value.selectedMonitors,
          image_set_type: value.mode,
        },
      });
    } catch (error) {
      logger.error("MonitorStore: Failed to save monitor config:", error);
    }
  },

  async reQueryMonitors() {
    try {
      const monitors = await daemonClient.getMonitors();

      if (!Array.isArray(monitors) || monitors.length === 0) {
        logger.warn("MonitorStore: No monitors found");
        return;
      }

      set({ monitorsList: monitors });
    } catch (error) {
      logger.error("MonitorStore: Error loading monitors:", error);
    }
  },
}));

/** The saved selection lives in the settings store's `monitors` section; mirror it here whenever it changes. */
function applyMonitorsConfig(monitors: UnifiedConfig["monitors"]): void {
  const selection: MonitorSelection = {
    selectedMonitors: monitors.selected_monitors || [],
    mode: monitors.image_set_type || "individual",
  };
  useMonitorStore.setState({ monitorSelection: selection });
  persistSelection(selection);
}

const initialMonitorsConfig = useSettingsStore.getState().config?.monitors;
if (initialMonitorsConfig) applyMonitorsConfig(initialMonitorsConfig);

const disposeSettingsSubscription = useSettingsStore.subscribe((state, prev) => {
  const monitors = state.config?.monitors;
  if (monitors && monitors !== prev.config?.monitors) applyMonitorsConfig(monitors);
});

if (import.meta.hot) {
  import.meta.hot.dispose(disposeSettingsSubscription);
}

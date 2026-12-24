import { create } from "zustand";
import { daemonClient } from "@/client";
import { logger } from "../utils/logger";
import { resolveWallpaperImageId } from "../utils/resolveWallpaperImageId";
import { useMonitorStore } from "./monitors";

interface LiveWallpaperState {
  displaysByImage: Map<number, string>;
  refresh: () => Promise<void>;
}

let latestRefresh = 0;

export const useLiveWallpaperStore = create<LiveWallpaperState>()((set) => ({
  displaysByImage: new Map(),

  refresh: async () => {
    const refresh = ++latestRefresh;
    try {
      const current = await daemonClient.getCurrentWallpapers();
      if (refresh !== latestRefresh) return;
      const displaysByImage = new Map<number, string>();
      for (const { name } of useMonitorStore.getState().monitorsList) {
        const id = resolveWallpaperImageId(current, name);
        if (id === null) continue;
        const others = displaysByImage.get(id);
        displaysByImage.set(id, others ? `${others}, ${name}` : name);
      }
      set({ displaysByImage });
    } catch (error) {
      logger.warn("Failed to load current wallpapers:", error);
    }
  },
}));

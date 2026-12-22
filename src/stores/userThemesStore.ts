import { create } from "zustand";
import { devtools } from "zustand/middleware";

import { daemonClient } from "../client/daemonClient";
import { themeTokens } from "../themes/themeCss";
import type { Theme } from "../themes/types";
import { logger } from "../utils/logger";

const CACHE_KEY = "waypaper-user-themes";

interface UserThemesState {
  themes: readonly Theme[];
}

interface UserThemesActions {
  loadFromDaemon: () => Promise<void>;
}

function usable(theme: Theme): boolean {
  try {
    themeTokens(theme);
    return true;
  } catch (e) {
    logger.warn(`Skipping user theme ${theme.name}`, { error: String(e) });
    return false;
  }
}

function readCache(): readonly Theme[] {
  try {
    return (JSON.parse(localStorage.getItem(CACHE_KEY) ?? "[]") as Theme[]).filter(usable);
  } catch {
    return [];
  }
}

export const useUserThemesStore = create<UserThemesState & UserThemesActions>()(
  devtools(
    (set) => ({
      themes: readCache(),

      async loadFromDaemon() {
        try {
          const themes = (await daemonClient.getThemes()).filter(usable);
          set({ themes }, false, "loadFromDaemon");
          localStorage.setItem(CACHE_KEY, JSON.stringify(themes));
        } catch (e) {
          logger.warn("Failed to load user themes", { error: String(e) });
        }
      },
    }),
    { name: "user-themes" },
  ),
);

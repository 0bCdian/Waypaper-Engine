import React, {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from "react";
import type { ThemeContextType } from "./types";
import type { Theme } from "../themes/types";
import { findTheme, mergeThemes } from "../themes/themes";
import { isPainted, paintTheme } from "../themes/themeCss";
import { logger } from "../utils/logger";
import { useSettingsStore } from "../stores/settingsStore";
import { useUserThemesStore } from "../stores/userThemesStore";

type ViewTransitionLike = {
  ready: Promise<void>;
  updateCallbackDone: Promise<void>;
  finished: Promise<void>;
};

const DEFAULT_THEME_NAME = "kolision-raw";

function hasThemeFn(name: string): boolean {
  return findTheme(name) !== undefined;
}

function readStoredTheme(): string | null {
  try {
    return localStorage.getItem("waypaper-theme");
  } catch {
    return null;
  }
}

function resolveInitialTheme(defaultTheme: string, persist: boolean): string {
  if (!persist) return defaultTheme;
  const stored = readStoredTheme();
  return stored && hasThemeFn(stored) ? stored : defaultTheme;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

type ThemeState = {
  currentTheme: string;
  lastChanged: number | undefined;
};

type ThemeAction = { type: "set-theme"; theme: string; timestamp: number };

function themeReducer(state: ThemeState, action: ThemeAction): ThemeState {
  switch (action.type) {
    case "set-theme":
      return { ...state, currentTheme: action.theme, lastChanged: action.timestamp };
  }
}

interface ThemeProviderProps {
  children: ReactNode;
  defaultTheme?: string;
  persist?: boolean;
}

export const ThemeProvider: React.FC<ThemeProviderProps> = ({
  children,
  defaultTheme = DEFAULT_THEME_NAME,
  persist = true,
}) => {
  const [themeState, dispatchTheme] = useReducer(
    themeReducer,
    { defaultTheme, persist },
    ({ defaultTheme: dt, persist: p }) => ({
      currentTheme: resolveInitialTheme(dt, p),
      lastChanged: undefined,
    }),
  );
  const { currentTheme, lastChanged } = themeState;
  const transitionInFlightRef = useRef(false);

  const userThemes = useUserThemesStore((s) => s.themes);
  const themes = useMemo(() => mergeThemes(userThemes), [userThemes]);
  const currentThemeMeta = themes.find((t) => t.name === currentTheme);

  const isDarkMode = currentThemeMeta?.category === "dark";
  const isLightMode = currentThemeMeta?.category === "light";

  const applyTheme = useCallback((theme: Theme) => {
    const root = document.documentElement;
    if (isPainted(theme)) return;

    const swap = () => {
      paintTheme(theme);
      document.body.removeAttribute("data-theme");
    };

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const doc = document as Document & {
      startViewTransition?: (callback: () => void) => ViewTransitionLike;
    };

    // One root-level cross-fade (Chromium). Chromium aborts a transition started while the
    // window is hidden or while another one runs, so those cases swap instantly instead.
    if (
      !reduceMotion &&
      document.visibilityState === "visible" &&
      !transitionInFlightRef.current &&
      typeof doc.startViewTransition === "function"
    ) {
      transitionInFlightRef.current = true;
      const transition = doc.startViewTransition(swap);
      const ignoreSkipped = () => {};
      transition.ready.catch(ignoreSkipped);
      transition.updateCallbackDone.catch(ignoreSkipped);
      void transition.finished.catch(ignoreSkipped).finally(() => {
        transitionInFlightRef.current = false;
      });
      return;
    }

    root.classList.add("disable-transitions");
    swap();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        root.classList.remove("disable-transitions");
      });
    });
  }, []);

  const setTheme = useCallback(
    (themeName: string) => {
      const theme = findTheme(themeName);
      if (!theme) {
        return;
      }

      dispatchTheme({ type: "set-theme", theme: themeName, timestamp: Date.now() });

      if (persist) {
        try {
          localStorage.setItem("waypaper-theme", themeName);
        } catch (error) {
          logger.warn("Failed to persist theme selection:", error);
        }
      }
    },
    [persist],
  );

  const toggleTheme = useCallback(() => {
    const current = findTheme(currentTheme);
    if (!current) return;

    const oppositeCategory = current.category === "dark" ? "light" : "dark";
    const oppositeTheme = themes.find((t) => t.category === oppositeCategory);

    if (oppositeTheme) {
      setTheme(oppositeTheme.name);
    }
  }, [currentTheme, setTheme, themes]);

  const resetTheme = useCallback(() => {
    setTheme(defaultTheme);
  }, [defaultTheme, setTheme]);

  const getThemeByName = useCallback((name: string): Theme | undefined => {
    return findTheme(name);
  }, []);

  const hasTheme = useCallback((name: string): boolean => {
    return hasThemeFn(name);
  }, []);

  const getAvailableThemes = useCallback((): readonly Theme[] => {
    return themes;
  }, [themes]);

  useEffect(() => {
    if (currentThemeMeta) applyTheme(currentThemeMeta);
  }, [currentThemeMeta, applyTheme]);

  const configTheme = useSettingsStore((s) =>
    s.errors.some((e) => e.key === "load") ? undefined : s.config?.app?.theme,
  );

  useEffect(() => {
    if (configTheme && hasThemeFn(configTheme)) setTheme(configTheme);
  }, [configTheme, userThemes, setTheme]);

  useEffect(() => {
    if (configTheme !== "system") return;

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const follow = () => setTheme(mediaQuery.matches ? "dark" : "light");

    follow();
    mediaQuery.addEventListener("change", follow);
    return () => mediaQuery.removeEventListener("change", follow);
  }, [configTheme, setTheme]);

  const contextValue: ThemeContextType = useMemo(
    () => ({
      currentTheme,
      themes,
      lastChanged,
      isDarkMode,
      isLightMode,
      currentThemeMeta,
      setTheme,
      toggleTheme,
      resetTheme,
      getTheme: getThemeByName,
      hasTheme,
      getAvailableThemes,
    }),
    [
      currentTheme,
      themes,
      lastChanged,
      isDarkMode,
      isLightMode,
      currentThemeMeta,
      setTheme,
      toggleTheme,
      resetTheme,
      getThemeByName,
      hasTheme,
      getAvailableThemes,
    ],
  );

  return <ThemeContext.Provider value={contextValue}>{children}</ThemeContext.Provider>;
};

export const useTheme = (): ThemeContextType => {
  const context = use(ThemeContext);
  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
};

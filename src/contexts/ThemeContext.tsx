import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Theme } from "../themes/types";
import { findTheme, initialThemeName, mergeThemes } from "../themes/themes";
import { isPainted, paintTheme } from "../themes/themeCss";
import { logger } from "../utils/logger";
import { useSettingsStore } from "../stores/settingsStore";
import { useUserThemesStore } from "../stores/userThemesStore";

type ViewTransitionLike = {
  ready: Promise<void>;
  updateCallbackDone: Promise<void>;
  finished: Promise<void>;
};

interface ThemeContextType {
  currentTheme: string;
  themes: readonly Theme[];
  setTheme: (themeName: string) => void;
  isDarkMode: boolean;
  currentThemeMeta: Theme | undefined;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [currentTheme, setCurrentTheme] = useState(initialThemeName);
  const transitionInFlightRef = useRef(false);

  const userThemes = useUserThemesStore((s) => s.themes);
  const themes = useMemo(() => mergeThemes(userThemes), [userThemes]);
  const currentThemeMeta = themes.find((t) => t.name === currentTheme);

  const isDarkMode = currentThemeMeta?.category === "dark";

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

  const setTheme = useCallback((themeName: string) => {
    if (!findTheme(themeName)) return;

    setCurrentTheme(themeName);
    try {
      localStorage.setItem("waypaper-theme", themeName);
    } catch (error) {
      logger.warn("Failed to persist theme selection:", error);
    }
  }, []);

  useEffect(() => {
    if (currentThemeMeta) applyTheme(currentThemeMeta);
  }, [currentThemeMeta, applyTheme]);

  const configTheme = useSettingsStore((s) =>
    s.errors.some((e) => e.key === "load") ? undefined : s.config?.app?.theme,
  );

  useEffect(() => {
    if (configTheme) setTheme(configTheme);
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
    () => ({ currentTheme, themes, isDarkMode, currentThemeMeta, setTheme }),
    [currentTheme, themes, isDarkMode, currentThemeMeta, setTheme],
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

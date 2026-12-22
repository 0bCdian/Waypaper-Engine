import type { Theme } from "../themes/types";

export interface ThemeContextType {
  currentTheme: string;
  themes: readonly Theme[];
  setTheme: (themeName: string) => void;
  toggleTheme: () => void;
  isDarkMode: boolean;
  isLightMode: boolean;
  syncWithSystem: boolean;
  setSyncWithSystem: (sync: boolean) => void;
  setSystemThemePreference: (mode: "light" | "dark" | "auto") => void;
  getAvailableThemes: () => readonly Theme[];
  currentThemeMeta: Theme | undefined;
  systemTheme: "light" | "dark" | "auto";
  lastChanged?: number;
  resetTheme: () => void;
  getTheme: (name: string) => Theme | undefined;
  hasTheme: (name: string) => boolean;
}

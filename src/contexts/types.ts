import type { Theme } from "../themes/types";

export interface ThemeContextType {
  currentTheme: string;
  themes: readonly Theme[];
  setTheme: (themeName: string) => void;
  toggleTheme: () => void;
  isDarkMode: boolean;
  isLightMode: boolean;
  getAvailableThemes: () => readonly Theme[];
  currentThemeMeta: Theme | undefined;
  lastChanged?: number;
  resetTheme: () => void;
  getTheme: (name: string) => Theme | undefined;
  hasTheme: (name: string) => boolean;
}

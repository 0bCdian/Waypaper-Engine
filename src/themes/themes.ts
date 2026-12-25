import { useUserThemesStore } from "../stores/userThemesStore";
import type { Theme, ThemeFile } from "./types";

const files = import.meta.glob<ThemeFile>("./builtin/*.json", { eager: true, import: "default" });

const byDisplayName = (a: Theme, b: Theme) => a.displayName.localeCompare(b.displayName);

export const builtInThemes: readonly Theme[] = Object.entries(files)
  .map(([path, file]): Theme => ({
    ...file,
    name: path.slice(path.lastIndexOf("/") + 1, -".json".length),
    source: "builtin",
  }))
  .sort(byDisplayName);

export function mergeThemes(userThemes: readonly Theme[]): readonly Theme[] {
  const replaced = new Set(userThemes.map((t) => t.name));
  return [
    ...builtInThemes.filter((t) => !replaced.has(t.name)),
    ...userThemes.toSorted(byDisplayName),
  ];
}

export function findTheme(name: string): Theme | undefined {
  return mergeThemes(useUserThemesStore.getState().themes).find((t) => t.name === name);
}

function readStoredTheme(): string | null {
  try {
    return localStorage.getItem("waypaper-theme");
  } catch {
    return null;
  }
}

export function initialThemeName(): string {
  const stored = readStoredTheme();
  return stored && findTheme(stored) ? stored : "kolision-raw";
}

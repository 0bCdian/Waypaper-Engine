import { useUserThemesStore } from "../stores/userThemesStore";
import type { Theme, ThemeFile } from "./types";

const files = import.meta.glob<ThemeFile>("./builtin/*.json", { eager: true, import: "default" });

export const builtInThemes: readonly Theme[] = Object.entries(files)
  .map(([path, file]): Theme => ({
    ...file,
    name: path.slice(path.lastIndexOf("/") + 1, -".json".length),
    source: "builtin",
  }))
  .sort((a, b) => a.displayName.localeCompare(b.displayName));

export function mergeThemes(userThemes: readonly Theme[]): readonly Theme[] {
  const replaced = new Set(userThemes.map((t) => t.name));
  return [...builtInThemes.filter((t) => !replaced.has(t.name)), ...userThemes];
}

export function findTheme(name: string): Theme | undefined {
  return mergeThemes(useUserThemesStore.getState().themes).find((t) => t.name === name);
}

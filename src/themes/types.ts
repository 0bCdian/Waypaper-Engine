export const PALETTE_KEYS = [
  "background",
  "lighter_background",
  "selection",
  "foreground",
  "muted",
  "accent",
  "red",
  "yellow",
  "green",
  "cyan",
  "blue",
  "magenta",
] as const;

export type Palette = Record<(typeof PALETTE_KEYS)[number], string>;

export interface ThemeFile {
  displayName: string;
  category: "light" | "dark";
  sourceUrl?: string;
  palette?: Partial<Palette>;
  tokens?: Record<string, string>;
}

export interface Theme extends ThemeFile {
  name: string;
  source: "builtin" | "user";
}

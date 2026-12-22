import { PALETTE_KEYS, type Palette, type Theme, type ThemeFile } from "./types.ts";

const SHAPE = {
  "radius-selector": "0.5rem",
  "radius-field": "0.5rem",
  "radius-box": "0.5rem",
  "size-selector": "0.25rem",
  "size-field": "0.25rem",
  border: "1px",
  depth: "1",
  noise: "0",
};

const COLOR_ROLES = [
  "primary",
  "secondary",
  "accent",
  "neutral",
  "info",
  "success",
  "warning",
  "error",
];

const REQUIRED_TOKENS = [
  "color-base-100",
  "color-base-200",
  "color-base-300",
  "color-base-content",
  ...COLOR_ROLES.flatMap((role) => [`color-${role}`, `color-${role}-content`]),
];

const HEX = /^#[0-9a-f]{6}$/i;
const SAFE_TOKEN = /^[a-z][a-z0-9-]*$/;
const SAFE_VALUE = /^[\w#%.,()/ +-]+$/;

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function readableOn(fill: string, palette: Palette): string {
  const best = (options: string[]) =>
    options.reduce((a, b) => (contrast(b, fill) > contrast(a, fill) ? b : a));
  const own = best([palette.background, palette.foreground]);
  return contrast(own, fill) >= 4.5 ? own : best(["#000000", "#ffffff"]);
}

function paletteTokens(palette: Partial<Palette>): Record<string, string> {
  const bad = PALETTE_KEYS.filter((key) => !HEX.test(palette[key] ?? ""));
  if (bad.length > 0) throw new Error(`palette needs #rrggbb for: ${bad.join(", ")}`);
  const p = palette as Palette;
  const fills: Record<string, string> = {
    primary: p.accent,
    secondary: p.magenta,
    accent: p.cyan,
    neutral: p.muted,
    info: p.blue,
    success: p.green,
    warning: p.yellow,
    error: p.red,
  };
  const tokens: Record<string, string> = {
    "color-base-100": p.background,
    "color-base-200": p.lighter_background,
    "color-base-300": p.selection,
    "color-base-content": p.foreground,
  };
  for (const [role, fill] of Object.entries(fills)) {
    tokens[`color-${role}`] = fill;
    tokens[`color-${role}-content`] = readableOn(fill, p);
  }
  return tokens;
}

export function themeTokens(theme: ThemeFile): Record<string, string> {
  const tokens: Record<string, string> = {
    ...SHAPE,
    ...(theme.palette && paletteTokens(theme.palette)),
    ...theme.tokens,
  };
  const missing = REQUIRED_TOKENS.filter((key) => !tokens[key]);
  if (missing.length > 0) throw new Error(`missing tokens: ${missing.join(", ")}`);
  for (const [key, value] of Object.entries(tokens)) {
    if (!SAFE_TOKEN.test(key) || !SAFE_VALUE.test(value)) {
      throw new Error(`invalid token ${key}: ${value}`);
    }
  }
  return tokens;
}

export function themeCss(theme: ThemeFile, selector = ":root"): string {
  const vars = Object.entries(themeTokens(theme)).map(([key, value]) => `--${key}: ${value};`);
  const scheme = theme.category === "light" ? "light" : "dark";
  return `${selector} { color-scheme: ${scheme}; ${vars.join(" ")} }`;
}

const STYLE_ID = "wp-theme";

export function paintTheme(theme: Theme): void {
  let style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement("style");
    style.id = STYLE_ID;
    document.head.append(style);
  }
  style.textContent = `@layer base { ${themeCss(theme)} }`;
  document.documentElement.setAttribute("data-theme", theme.name);
}

export function isPainted(theme: Theme): boolean {
  return (
    document.documentElement.getAttribute("data-theme") === theme.name &&
    document.getElementById(STYLE_ID)?.textContent === `@layer base { ${themeCss(theme)} }`
  );
}

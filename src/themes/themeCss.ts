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

type Rgb = [number, number, number];

const OKLCH = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?\s*\)$/i;

const encode = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const decode = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

function parseColor(value: string): Rgb | null {
  if (HEX.test(value)) {
    return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16) / 255) as Rgb;
  }
  const match = OKLCH.exec(value);
  if (!match) return null;
  const lightness = Number(match[1]) / (match[2] ? 100 : 1);
  const hue = (Number(match[4]) * Math.PI) / 180;
  const a = Number(match[3]) * Math.cos(hue);
  const b = Number(match[3]) * Math.sin(hue);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((c) => encode(Math.min(1, Math.max(0, c)))) as Rgb;
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map(decode) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function rgbContrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function contrast(a: string, b: string): number {
  const [x, y] = [parseColor(a), parseColor(b)];
  return x && y ? rgbContrast(x, y) : 1;
}

export function readableAlpha(
  tokens: Record<string, string>,
  lightest: number,
  target: number,
): number {
  const text = parseColor(tokens["color-base-content"]!);
  const surfaces = ["color-base-100", "color-base-200"].map((key) => parseColor(tokens[key]!));
  if (!text) return 1;
  const readable = (alpha: number) =>
    surfaces.every(
      (surface) =>
        surface &&
        rgbContrast(text.map((c, i) => c * alpha + surface[i]! * (1 - alpha)) as Rgb, surface) >=
          target,
    );
  for (let percent = lightest * 100; percent < 100; percent++) {
    if (readable(percent / 100)) return Math.round(percent) / 100;
  }
  return 1;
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
  const tokens = themeTokens(theme);
  const vars = Object.entries({
    ...tokens,
    "wp-stage-keep": theme.category === "light" ? "100%" : "86%",
    "wp-muted-alpha": readableAlpha(tokens, 0.72, 5.5),
    "wp-faint-alpha": readableAlpha(tokens, 0.6, 4.5),
  }).map(([key, value]) => `--${key}: ${value};`);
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

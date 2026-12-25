/** Lowercase `#rgb` or `#rrggbb`, or null if invalid */
export function canonicalHex(s: string): string | null {
  const t = String(s).trim();
  if (/^#[0-9a-fA-F]{6}$/i.test(t)) return t.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/i.test(t)) {
    const r = t[1]!;
    const g = t[2]!;
    const b = t[3]!;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return null;
}

export function hexToRgbTuple(hex: string): [number, number, number] | null {
  const c = canonicalHex(hex);
  if (!c) return null;
  return [
    Number.parseInt(c.slice(1, 3), 16),
    Number.parseInt(c.slice(3, 5), 16),
    Number.parseInt(c.slice(5, 7), 16),
  ];
}

export function rgbTupleToHex(r: number, g: number, b: number): string {
  const clampCh = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const x = (n: number) => clampCh(n).toString(16).padStart(2, "0");
  return `#${x(r)}${x(g)}${x(b)}`;
}

export function rgb255ToHsl(
  r255: number,
  g255: number,
  b255: number,
): { h: number; s: number; l: number } {
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  const d = max - min;
  if (d >= 1e-10) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        break;
      case g:
        h = ((b - r) / d + 2) / 6;
        break;
      default:
        h = ((r - g) / d + 4) / 6;
        break;
    }
  }
  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hslToRgb255(h: number, s: number, light: number): [number, number, number] {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(100, s)) / 100;
  const ll = Math.max(0, Math.min(100, light)) / 100;
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hh < 60) [rp, gp, bp] = [c, x, 0];
  else if (hh < 120) [rp, gp, bp] = [x, c, 0];
  else if (hh < 180) [rp, gp, bp] = [0, c, x];
  else if (hh < 240) [rp, gp, bp] = [0, x, c];
  else if (hh < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];
  return [Math.round((rp + m) * 255), Math.round((gp + m) * 255), Math.round((bp + m) * 255)];
}

/** Stable ordered dedupe; skips blanks and invalid tokens */
export function normalizedPalette(colors: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of colors) {
    const c = canonicalHex(raw.trim());
    if (!c || seen.has(c)) continue;
    seen.add(c);
    out.push(c);
  }
  return out;
}

export function palettesEqual(a: string[], b: string[]): boolean {
  const na = normalizedPalette(a);
  const nb = normalizedPalette(b);
  return na.length === nb.length && na.every((c, i) => c === nb[i]);
}

/** CSS-safe fill for invalid legacy palette tokens */
export function swatchCssFill(hexRaw: string): string {
  return canonicalHex(hexRaw.trim()) ?? "#737373";
}

export function colorPickerValue(hex: string): string {
  return canonicalHex(hex) ?? "#000000";
}

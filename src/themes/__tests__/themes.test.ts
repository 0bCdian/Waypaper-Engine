import { describe, expect, it } from "vitest";
import { contrast, themeCss, themeTokens } from "../themeCss";
import { builtInThemes, mergeThemes } from "../themes";
import type { Theme, ThemeFile } from "../types";

const nord = builtInThemes.find((t) => t.name === "omarchy-nord")!;

describe("built-in themes", () => {
  it("all resolve to a full token set", () => {
    expect(builtInThemes.length).toBeGreaterThan(90);
    for (const theme of builtInThemes) expect(() => themeTokens(theme), theme.name).not.toThrow();
  });
});

describe("palette themes", () => {
  it("maps palette colours onto roles unchanged", () => {
    expect(themeTokens(nord)).toMatchObject({
      "color-base-100": "#2e3440",
      "color-base-content": "#d8dee9",
      "color-primary": "#81a1c1",
      "color-error": "#bf616a",
    });
  });

  it("picks readable text for every filled role", () => {
    for (const theme of builtInThemes.filter((t) => t.palette)) {
      const tokens = themeTokens(theme);
      for (const role of ["primary", "secondary", "accent", "neutral", "info", "success"]) {
        const ratio = contrast(tokens[`color-${role}`], tokens[`color-${role}-content`]);
        expect(ratio, `${theme.name} ${role}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("lets tokens override the palette", () => {
    const css = themeCss({ ...nord, tokens: { "color-primary": "#ffffff", border: "3px" } });
    expect(css).toContain("--color-primary: #ffffff;");
    expect(css).toContain("--border: 3px;");
  });
});

describe("invalid themes", () => {
  const withTokens = (tokens: Record<string, string>): ThemeFile => ({ ...nord, tokens });

  it("rejects incomplete colours", () => {
    expect(() => themeTokens({ ...nord, palette: { accent: "#fff" } })).toThrow(/background/);
    expect(() => themeTokens({ ...nord, palette: undefined })).toThrow(/color-base-100/);
  });

  it("rejects values and names that could break out of the rule", () => {
    expect(() => themeTokens(withTokens({ border: "1px; } body { display: none" }))).toThrow();
    expect(() => themeTokens(withTokens({ "x: red; --y": "1" }))).toThrow();
    expect(() => themeTokens(withTokens({ noise: "url(https://example.com/x)" }))).toThrow();
  });
});

describe("mergeThemes", () => {
  it("lets a user theme replace a built-in with the same name", () => {
    const mine: Theme = { ...nord, name: "nord", source: "user" };
    expect(mergeThemes([mine]).filter((t) => t.name === "nord")).toEqual([mine]);
  });
});

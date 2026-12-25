import { describe, it, expect } from "vitest";
import {
  parseWallhavenResolution,
  computeResolutionMatch,
  largestMonitor,
} from "../wallhavenResolutionMatch";

const mon1080p = { width: 1920, height: 1080 };
const monUltrawide = { width: 3440, height: 1440 };

describe("parseWallhavenResolution", () => {
  it.each([
    [" 1920x1080 ", { w: 1920, h: 1080 }],
    ["3840X2160", { w: 3840, h: 2160 }],
    ["2560×1440", { w: 2560, h: 1440 }],
    ["", null],
    ["AxB", null],
    ["0x1080", null],
  ])("parses %j", (text, expected) => {
    expect(parseWallhavenResolution(text)).toEqual(expected);
  });
});

describe("computeResolutionMatch", () => {
  it.each([
    ["1920x1080", mon1080p, "exact", "badge-success"],
    ["3840x2160", mon1080p, "exact", "badge-success"],
    ["2048x1080", mon1080p, "good", "badge-neutral"],
    ["1920x900", mon1080p, "upscale", "badge-warning"],
    ["1080x1920", mon1080p, "crop", "badge-warning"],
    ["3440x1440", mon1080p, "crop", "badge-warning"],
    ["1920x1080", monUltrawide, "crop", "badge-warning"],
  ])("%s on %o is %s", (resolution, monitor, state, badgeClass) => {
    expect(computeResolutionMatch(resolution, monitor)).toMatchObject({ state, badgeClass });
  });

  it("labels an upscale with its factor", () => {
    expect(computeResolutionMatch("960x540", mon1080p)?.label).toBe("Upscale 2.0×");
  });

  it("returns null for an unreadable resolution", () => {
    expect(computeResolutionMatch("bad", mon1080p)).toBeNull();
  });
});

describe("largestMonitor", () => {
  it("returns null for empty list", () => {
    expect(largestMonitor([])).toBeNull();
  });

  it("returns the monitor with the largest pixel count", () => {
    const monitors = [
      { width: 1920, height: 1080 },
      { width: 3840, height: 2160 },
      { width: 2560, height: 1440 },
    ];
    expect(largestMonitor(monitors)).toBe(monitors[1]);
  });

  it("handles monitors with equal pixel count (returns first match)", () => {
    const a = { width: 1920, height: 1080 };
    const b = { width: 2160, height: 960 }; // same pixel count
    expect(largestMonitor([a, b])).toBe(a);
  });
});

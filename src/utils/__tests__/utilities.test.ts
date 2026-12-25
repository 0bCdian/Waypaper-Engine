import { describe, it, expect } from "vitest";
import {
  getThumbnailSrc,
  toSeconds,
  toHoursAndMinutes,
  parseResolution,
  fitMonitorLayout,
} from "../utilities";
import type { Monitor } from "../../../electron/daemon-go-types";

describe("getThumbnailSrc", () => {
  const sizes = { default: "/default.jpg", "720p": "/720p.jpg", "1080p": "/1080p.jpg" };
  const none = { default: "", "720p": "", "1080p": "" };

  it.each([
    ["the preferred size", sizes, "image", "1080p", "/1080p.jpg"],
    [
      "the default when the preferred size is blank",
      { ...sizes, "1080p": " " },
      "image",
      "1080p",
      "/default.jpg",
    ],
    ["the default without a preference", sizes, "image", undefined, "/default.jpg"],
    ["720p without a default", { ...sizes, default: "" }, "image", undefined, "/720p.jpg"],
    ["the original without thumbnails", none, "image", undefined, "/original"],
    ["the original for a gif", sizes, "gif", undefined, "/original"],
    ["nothing for a web page without thumbnails", none, "web", undefined, ""],
  ] as const)("uses %s", (_, thumbnails, media_type, preferred, expected) => {
    expect(getThumbnailSrc({ thumbnails, media_type, path: "/original" }, preferred)).toBe(
      expected,
    );
  });
});

describe("hours and minutes", () => {
  it("converts to seconds and back, dropping leftover seconds", () => {
    expect(toSeconds(1, 30)).toBe(5400);
    expect(toHoursAndMinutes(5400)).toEqual({ hours: 1, minutes: 30 });
    expect(toHoursAndMinutes(3661)).toEqual({ hours: 1, minutes: 1 });
    expect(toHoursAndMinutes(86400)).toEqual({ hours: 24, minutes: 0 });
  });
});

describe("parseResolution", () => {
  it("parses width and height", () => {
    expect(parseResolution("1920x1080")).toEqual({ width: 1920, height: 1080 });
  });
});

describe("fitMonitorLayout", () => {
  const box = { width: 600, height: 400 };

  function monitor(name: string, width: number, height: number, x: number, y: number): Monitor {
    return { name, width, height, x, y, scale: 1, refresh_rate: 60, transform: 0, enabled: true };
  }

  it("fits stacked monitors by height so the layout never exceeds the box", () => {
    // Issue #225: two 2560x1440 monitors stacked vertically (bbox 2560x2880).
    const monitors = [monitor("DP-1", 2560, 1440, 0, 0), monitor("eDP-1", 2560, 1440, 0, 1440)];

    const layout = fitMonitorLayout(monitors, box);

    // Height is the binding constraint: 400 / 2880
    expect(layout.scale).toBeCloseTo(400 / 2880);
    expect(layout.width).toBeCloseTo(2560 * (400 / 2880));
    expect(layout.height).toBeCloseTo(400);
    expect(layout.width).toBeLessThanOrEqual(box.width);
    expect(layout.height).toBeLessThanOrEqual(box.height);
  });

  it("fits side-by-side monitors by width", () => {
    const monitors = [monitor("A", 2560, 1440, 0, 0), monitor("B", 2560, 1440, 2560, 0)];

    const layout = fitMonitorLayout(monitors, box);

    // Width is the binding constraint: 600 / 5120
    expect(layout.scale).toBeCloseTo(600 / 5120);
    expect(layout.width).toBeCloseTo(600);
    expect(layout.height).toBeCloseTo(1440 * (600 / 5120));
  });

  it("normalizes negative origins so all positions stay inside the layout", () => {
    const monitors = [monitor("A", 1920, 1080, -1920, 0), monitor("B", 1920, 1080, 0, 0)];

    const layout = fitMonitorLayout(monitors, box);

    expect(layout.origin).toEqual({ x: -1920, y: 0 });
    // Bounding box is 3840x1080; width binds: 600 / 3840
    expect(layout.scale).toBeCloseTo(600 / 3840);
    expect(layout.width).toBeCloseTo(600);
    // Position of monitor A relative to origin lands at 0, B at half the width
    expect((monitors[0]!.x - layout.origin.x) * layout.scale).toBeCloseTo(0);
    expect((monitors[1]!.x - layout.origin.x) * layout.scale).toBeCloseTo(300);
  });

  it("returns an empty layout for no monitors", () => {
    expect(fitMonitorLayout([], box)).toEqual({
      scale: 0,
      width: 0,
      height: 0,
      origin: { x: 0, y: 0 },
    });
  });
});

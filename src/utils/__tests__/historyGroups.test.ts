import { describe, it, expect } from "vitest";
import { formatHistoryTime, groupHistoryByDay } from "../historyGroups";
import { sampleHistoryEntry } from "../../test/mocks/fixtures";

const now = new Date(2026, 11, 24, 1, 0);
const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute).toISOString();

describe("groupHistoryByDay", () => {
  it("splits on calendar days, not 24 hour windows", () => {
    const entries = [at(24, 0, 30), at(23, 23, 50), at(23, 2), at(22, 23), at(1, 12)].map(
      (set_at, i) => sampleHistoryEntry(10 - i, { set_at }),
    );
    const groups = groupHistoryByDay(entries, now);
    expect(groups.map((g) => [g.label, g.entries.length])).toEqual([
      ["Today", 1],
      ["Yesterday", 2],
      ["Earlier", 2],
    ]);
  });
});

describe("formatHistoryTime", () => {
  it("is relative today, a clock time yesterday and days before that", () => {
    expect(formatHistoryTime(at(24, 1), now)).toBe("just now");
    expect(formatHistoryTime(at(24, 0, 30), now)).toBe("30m ago");
    expect(formatHistoryTime(at(23, 23, 50), now)).toMatch(/50/);
    expect(formatHistoryTime(at(22, 23), now)).toBe("2d ago");
  });
});

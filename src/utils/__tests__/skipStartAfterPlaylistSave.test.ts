import { describe, expect, it } from "vitest";
import type { ActivePlaylistInstance } from "../../../electron/daemon-go-types";
import { shouldSkipPlaylistStartAfterUpdate } from "../skipStartAfterPlaylistSave";

const baseActive = (over: Partial<ActivePlaylistInstance>): ActivePlaylistInstance => ({
  playlist_id: 1,
  playlist_name: "P",
  playlist_type: "manual",
  current_index: 0,
  current_image_id: 10,
  total_images: 3,
  paused: false,
  started_at: new Date().toISOString(),
  next_change_at: null,
  slot_started_at: null,
  monitors: ["DP-1"],
  applied_to: ["DP-1"],
  extend: false,
  ...over,
});

describe("shouldSkipPlaylistStartAfterUpdate", () => {
  it.each([
    ["already running there", {}, ["DP-1"], false, true],
    ["same monitors in another order", { monitors: ["B", "A"] }, ["A", "B"], false, true],
    [
      "a declared monitor is unplugged",
      { monitors: ["A", "B"], applied_to: ["A"] },
      ["A", "B"],
      false,
      true,
    ],
    ["another playlist is running", { playlist_id: 2 }, ["DP-1"], false, false],
    ["extend differs", { monitors: ["A", "B"] }, ["A", "B"], true, false],
    ["monitors differ", { monitors: ["DP-1", "A"] }, ["DP-1"], false, false],
  ])("%s", (_, running, selectedMonitors, extend, expected) => {
    expect(
      shouldSkipPlaylistStartAfterUpdate({
        savedId: 1,
        activePlaylists: [baseActive(running)],
        selectedMonitors,
        extend,
      }),
    ).toBe(expected);
  });
});

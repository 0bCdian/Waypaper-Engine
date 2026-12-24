import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import useNotifications from "../useNotifications";

const handlers: Record<string, (payload: unknown) => void> = {};
const addToast = vi.fn();

vi.mock("@/client", () => ({
  daemonClient: {
    on: (event: string, fn: (payload: unknown) => void) => {
      handlers[event] = fn;
      return () => delete handlers[event];
    },
  },
}));
vi.mock("../../stores/settingsStore", () => ({
  useSettingsStore: (select: (state: unknown) => unknown) =>
    select({ config: { app: { notifications: true } } }),
}));
vi.mock("../../stores/toastStore", () => ({
  useToastStore: (select: (state: unknown) => unknown) => select({ addToast }),
}));

describe("useNotifications", () => {
  beforeEach(() => {
    addToast.mockClear();
    renderHook(() => useNotifications());
  });

  it.each([
    [
      "wallpaper_restore_failed",
      { backend: "awww", error: "socket missing" },
      "Could not restore wallpaper: socket missing (backend: awww)",
    ],
    ["playlist_started", { applied_to: ["DP-1", "DP-2"] }, "Playlist started on DP-1, DP-2"],
    [
      "playlist_no_compatible_item",
      { playlist_name: "Night", media_type: "video" },
      'Cannot play "Night": no installed backend supports video wallpapers',
    ],
  ])("describes %s with what the daemon sends", (event, payload, message) => {
    handlers[event]!(payload);

    expect(addToast.mock.calls[0]![0]).toBe(message);
  });
});

import { vi, describe, it, expect, beforeEach } from "vitest";
import { act } from "@testing-library/react";
import type { ActivePlaylistInstance } from "../../../electron/daemon-go-types";

describe("useActivePlaylistStore", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  async function getStore() {
    const mod = await import("../activePlaylistStore");
    return mod.useActivePlaylistStore;
  }

  const sampleActive: ActivePlaylistInstance = {
    playlist_id: 1,
    playlist_name: "My Playlist",
    playlist_type: "manual",
    current_index: 0,
    current_image_id: 42,
    total_images: 5,
    paused: false,
    started_at: new Date().toISOString(),
    next_change_at: null,
    slot_started_at: null,
    monitors: ["HDMI-A-1"],
    applied_to: ["HDMI-A-1"],
    extend: false,
  };

  it("setActivePlaylist and clear", async () => {
    const useActivePlaylistStore = await getStore();

    act(() => {
      useActivePlaylistStore.getState().setActivePlaylist(sampleActive);
    });
    expect(useActivePlaylistStore.getState().activePlaylist).toEqual(sampleActive);

    act(() => {
      useActivePlaylistStore.getState().clear();
    });
    expect(useActivePlaylistStore.getState().activePlaylist).toBeNull();
  });
});

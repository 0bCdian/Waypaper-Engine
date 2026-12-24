import { beforeEach, describe, expect, it, vi } from "vitest";

const { getActivePlaylists, getPlaylist } = vi.hoisted(() => ({
  getActivePlaylists: vi.fn(),
  getPlaylist: vi.fn(),
}));
vi.mock("@/client", () => ({
  daemonClient: new Proxy(
    { getActivePlaylists, getPlaylist },
    { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? vi.fn().mockResolvedValue([]) },
  ),
}));

import { refreshActivePlaylist } from "../useSetLastActivePlaylist";
import { useActivePlaylistStore } from "../../stores/activePlaylistStore";
import { useMonitorStore } from "../../stores/monitors";

const select = (...selectedMonitors: string[]) =>
  useMonitorStore.setState({ monitorSelection: { selectedMonitors, mode: "individual" } as never });
const activeId = () => useActivePlaylistStore.getState().activePlaylist?.playlist_id;

describe("refreshActivePlaylist", () => {
  beforeEach(() => {
    useActivePlaylistStore.getState().clear();
    getActivePlaylists.mockResolvedValue([{ playlist_id: 3, monitors: ["A"] }]);
    getPlaylist.mockResolvedValue(null);
  });

  it("shows the running playlist when no display is selected", async () => {
    select();
    await refreshActivePlaylist();
    expect(activeId()).toBe(3);
  });

  it("hides a playlist running on another display", async () => {
    select("B");
    await refreshActivePlaylist();
    expect(activeId()).toBeUndefined();
  });

  it("drops a reply that arrives after the selection changed", async () => {
    select("A");
    const pending = refreshActivePlaylist();
    select("B");
    await pending;
    expect(activeId()).toBeUndefined();
  });
});

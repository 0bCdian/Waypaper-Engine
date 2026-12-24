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
import { usePlaylistStore } from "../../stores/playlist";

const select = (...selectedMonitors: string[]) =>
  useMonitorStore.setState({ monitorSelection: { selectedMonitors, mode: "individual" } as never });
const activeId = () => useActivePlaylistStore.getState().activePlaylist?.playlist_id;

describe("refreshActivePlaylist", () => {
  beforeEach(() => {
    localStorage.clear();
    usePlaylistStore.setState({ combination: null });
    usePlaylistStore.getState().clearPlaylist();
    useActivePlaylistStore.getState().clear();
    useMonitorStore.setState({ monitorsList: [{ name: "A" }, { name: "B" }] as never });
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

describe("unsaved playlist work", () => {
  const strip = () => usePlaylistStore.getState().playlist.images.map((i) => i.image_id);
  const add = (...ids: number[]) => usePlaylistStore.getState().addImagesToPlaylist(ids);
  const running = (...list: [number, string][]) =>
    getActivePlaylists.mockResolvedValue(
      list.map(([playlist_id, monitor]) => ({ playlist_id, monitors: [monitor] })),
    );
  const show = async (monitor: string) => {
    select(monitor);
    await refreshActivePlaylist();
  };

  beforeEach(() => {
    localStorage.clear();
    usePlaylistStore.setState({ combination: null });
    usePlaylistStore.getState().clearPlaylist();
    useActivePlaylistStore.getState().clear();
    useMonitorStore.setState({ monitorsList: [{ name: "A" }, { name: "B" }] as never });
    getPlaylist.mockImplementation(async (id: number) => ({
      id,
      name: `playlist ${id}`,
      configuration: { type: "timer" },
      images: [{ image_id: id * 10 }],
    }));
    running();
  });

  it("keeps a new playlist per monitor combination", async () => {
    await show("A");
    add(1, 2);
    await show("B");
    expect(strip()).toEqual([]);
    add(3);
    await show("A");
    expect(strip()).toEqual([1, 2]);
    await refreshActivePlaylist({ playlistsChanged: true });
    expect(strip()).toEqual([1, 2]);
    expect(usePlaylistStore.getState().isDirty).toBe(true);
  });

  it("keeps edits to a running playlist when the monitor or a playlist changes", async () => {
    running([3, "A"]);
    await show("A");
    add(1);
    await show("B");
    await show("A");
    await refreshActivePlaylist({ playlistsChanged: true });
    expect(strip()).toEqual([30, 1]);
  });

  it("rereads a running playlist without unsaved edits when playlists change", async () => {
    running([3, "A"]);
    await show("A");
    getPlaylist.mockResolvedValue({ id: 3, configuration: {}, images: [{ image_id: 7 }] });
    await refreshActivePlaylist({ playlistsChanged: true });
    expect(strip()).toEqual([7]);
  });

  it.each([
    ["stops", [] as [number, string][], []],
    ["is replaced", [[4, "A"]] as [number, string][], [40]],
  ])("drops edits once the running playlist %s, viewed or not", async (_, next, expected) => {
    running([3, "A"]);
    await show("A");
    add(1);
    await show("B");
    running(...next);
    await refreshActivePlaylist();
    running([3, "A"]);
    await refreshActivePlaylist();
    running(...next);
    await show("A");
    expect(strip()).toEqual(expected);
  });

  it("drops a new playlist once another one runs there", async () => {
    await show("A");
    add(1);
    running([4, "A"]);
    await refreshActivePlaylist();
    running();
    await refreshActivePlaylist();
    expect(strip()).toEqual([]);
  });

  it("drops nothing while the daemon is unreachable", async () => {
    running([3, "A"]);
    await show("A");
    add(1);
    getActivePlaylists.mockRejectedValue(new Error("down"));
    await show("B");
    expect(strip()).toEqual([]);
    await show("A");
    expect(strip()).toEqual([30, 1]);
  });

  it("removes deleted images from stored work", async () => {
    await show("A");
    add(1, 2);
    await show("B");
    usePlaylistStore.getState().dropDeletedImages([1]);
    await show("A");
    expect(strip()).toEqual([2]);
  });
});

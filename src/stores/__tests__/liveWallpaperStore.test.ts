import { expect, it, vi } from "vitest";
import { createMockAPI } from "../../test/mocks/apiRenderer";
import { useLiveWallpaperStore } from "../liveWallpaperStore";
import { useMonitorStore, type StoreMonitor } from "../monitors";

const api = createMockAPI();
Object.defineProperty(window, "API_RENDERER", { value: api, configurable: true });

const showing = (slots: [string, number][]) => ({
  backend: "",
  image_id: 0,
  image_name: "",
  image_path: "",
  mode: "individual",
  monitors: slots.map(([monitor_name, image_id]) => ({ monitor_name, image_id })),
});

it("groups connected displays by image and ignores stale responses", async () => {
  useMonitorStore.setState({
    monitorsList: ["DP-1", "DP-2", "DP-3"].map((name) => ({ name }) as StoreMonitor),
  });
  let resolveStale: (value: unknown) => void = () => {};
  api.goDaemon.getCurrentWallpapers = vi
    .fn()
    .mockReturnValueOnce(new Promise((resolve) => (resolveStale = resolve)))
    .mockResolvedValueOnce(
      showing([
        ["DP-1", 7],
        ["DP-2", 7],
        ["DP-3", 9],
        ["OLD-1", 4],
      ]),
    );

  const { refresh } = useLiveWallpaperStore.getState();
  const stale = refresh();
  await refresh();
  resolveStale(showing([["DP-1", 1]]));
  await stale;

  expect([...useLiveWallpaperStore.getState().displaysByImage]).toEqual([
    [7, "DP-1, DP-2"],
    [9, "DP-3"],
  ]);
});

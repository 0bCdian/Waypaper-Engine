import { vi, describe, it, expect, beforeEach } from "vitest";
import type { WallhavenWallpaper } from "../wallhavenStore";

const importImages = vi.fn();
const on = vi.fn();
vi.mock("@/client", () => ({
  daemonClient: {
    importImages: (...a: unknown[]) => importImages(...a),
    on: (...a: unknown[]) => on(...a),
    setWallpaper: vi.fn().mockResolvedValue(undefined),
    updateImage: vi.fn(),
  },
}));

const wp = (id: string) =>
  ({ id, path: `/p/${id}`, tags: [], colors: [] }) as unknown as WallhavenWallpaper;

describe("wallhavenStore downloads", () => {
  beforeEach(() => {
    vi.resetModules();
    importImages.mockReset();
    Object.defineProperty(window, "API_RENDERER", {
      value: {
        wallhaven: {
          download: vi.fn().mockResolvedValue("/tmp/x"),
          detail: vi.fn().mockResolvedValue(null),
        },
      },
      writable: true,
      configurable: true,
    });
  });

  async function stores() {
    const { useWallhavenStore } = await import("../wallhavenStore");
    const { useToastStore } = await import("../toastStore");
    useToastStore.setState({ toasts: [] });
    return { w: useWallhavenStore, t: useToastStore };
  }

  it.each(["downloadToGallery", "downloadImportAndSet", "downloadSelected"] as const)(
    "%s marks the wallpaper as downloaded",
    async (path) => {
      importImages.mockResolvedValue({ batch_id: "1" });
      on.mockImplementation((_event, processed: (data: unknown) => void) => {
        queueMicrotask(() => processed({ batch_id: "1", image: { id: 5 } }));
        return () => {};
      });
      const { w } = await stores();
      w.setState({ results: [wp("a")], selectedWallpapers: new Set(["a"]) });

      if (path === "downloadSelected") await w.getState().downloadSelected();
      else if (path === "downloadToGallery") await w.getState().downloadToGallery(wp("a"));
      else await w.getState().downloadImportAndSet(wp("a"), "*", "individual");

      expect(w.getState().downloadedIds.has("a")).toBe(true);
    },
  );

  it("toasts an error when a download fails", async () => {
    importImages.mockRejectedValue(new Error("boom"));
    const { w, t } = await stores();
    expect(await w.getState().downloadToGallery(wp("a"))).toBeNull();
    expect(t.getState().toasts.map((x) => x.type)).toEqual(["error"]);
  });

  it("does not toast when already downloading", async () => {
    const { w, t } = await stores();
    w.setState({ downloadingIds: new Set(["a"]) });
    expect(await w.getState().downloadToGallery(wp("a"))).toBeNull();
    expect(t.getState().toasts).toHaveLength(0);
  });

  it("downloadSelected shows one summary toast, no per-item toasts", async () => {
    importImages.mockRejectedValue(new Error("import failed"));
    const { w, t } = await stores();
    w.setState({
      results: [wp("a"), wp("b")],
      selectedWallpapers: new Set(["a", "b"]),
      scrollMode: "paginated",
    });
    await w.getState().downloadSelected();
    const toasts = t.getState().toasts;
    expect(toasts).toHaveLength(1);
    expect(toasts[0]?.message).toBe("Downloaded 0 of 2 wallpapers; 2 failed");
  });
});

describe("wallhavenStore paging", () => {
  const search = vi.fn(async ({ page }: Record<string, string>) => ({
    data: [wp(`p${page}`)],
    meta: { current_page: Number(page), last_page: 5, per_page: 24, total: 120, seed: "abc" },
  }));
  const ids = (wallpapers: WallhavenWallpaper[]) => wallpapers.map(({ id }) => id);

  async function loadStore() {
    vi.resetModules();
    search.mockClear();
    Object.defineProperty(window, "API_RENDERER", {
      value: { wallhaven: { search } },
      writable: true,
      configurable: true,
    });
    const { useWallhavenStore } = await import("../wallhavenStore");
    useWallhavenStore.setState({ requestsPerPage: 2 });
    return useWallhavenStore;
  }

  async function openPage(store: Awaited<ReturnType<typeof loadStore>>, page: number) {
    store.getState().setPage(page);
    await store.getState().search();
  }

  it("combines requests into one page and stops at the last one", async () => {
    const store = await loadStore();
    await openPage(store, 2);
    expect(ids(store.getState().results)).toEqual(["p3", "p4"]);
    expect(store.getState().meta).toMatchObject({ current_page: 2, last_page: 3 });
    expect(search.mock.calls[1]?.[0]).toMatchObject({ page: "4", seed: "abc" });
    await openPage(store, 3);
    expect(ids(store.getState().results)).toEqual(["p5"]);
  });

  it("sends the direction, and the period only for the top list", async () => {
    const store = await loadStore();
    store.setState({ requestsPerPage: 1 });
    store.getState().setOrder("asc");
    store.getState().setTopRange("1w");
    await store.getState().search();
    expect(search.mock.lastCall?.[0]).toMatchObject({ order: "asc" });
    expect(search.mock.lastCall?.[0]).not.toHaveProperty("topRange");
    store.getState().setSorting("toplist");
    await store.getState().search();
    expect(search.mock.lastCall?.[0]).toMatchObject({ sorting: "toplist", topRange: "1w" });
  });

  it("continues infinite scroll after a combined page, even when the next one is cached", async () => {
    const store = await loadStore();
    await openPage(store, 2);
    await openPage(store, 1);
    store.getState().setScrollMode("infinite");
    await store.getState().loadNextPage();
    expect(ids(store.getState().infiniteResults)).toEqual(["p1", "p2", "p3"]);
    expect(search).toHaveBeenCalledTimes(4);
  });
});

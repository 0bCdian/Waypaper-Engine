import { create } from "zustand";
import type { MonitorMode } from "../../electron/daemon-go-types";
import { notifyWallpaperApplyFailed } from "../utils/daemonUserFacingError";
import { logger } from "../utils/logger";
import { useToastStore } from "./toastStore";
import { daemonClient } from "@/client";

interface WallhavenThumb {
  large: string;
  original: string;
  small: string;
}

interface WallhavenTag {
  id: number;
  name: string;
  purity: string;
  category?: string;
}

export interface WallhavenWallpaper {
  id: string;
  url: string;
  short_url: string;
  views: number;
  favorites: number;
  source: string;
  purity: string;
  category: string;
  dimension_x: number;
  dimension_y: number;
  resolution: string;
  ratio: string;
  file_size: number;
  file_type: string;
  created_at: string;
  colors: string[];
  path: string;
  thumbs: WallhavenThumb;
  tags?: WallhavenTag[];
}

interface WallhavenSearchMeta {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
  seed?: string | null;
}

interface WallhavenSearchResponse {
  data: WallhavenWallpaper[];
  meta: WallhavenSearchMeta;
}

export type WallhavenCategory = "general" | "anime" | "people";
export type WallhavenPurity = "sfw" | "sketchy" | "nsfw";
export type WallhavenSorting =
  | "date_added"
  | "relevance"
  | "random"
  | "views"
  | "favorites"
  | "toplist"
  | "hot";

export type WallhavenOrder = "desc" | "asc";
export type WallhavenTopRange = "1d" | "3d" | "1w" | "1M" | "3M" | "6M" | "1y";

export type WallhavenScrollMode = "paginated" | "infinite";

/**
 * Aspect-ratio filter groups for the Wallhaven toolbar.
 * Source: Wallhaven public search page ratio options.
 */
export const WALLHAVEN_RATIO_GROUPS: { label: string; ratios: string[] }[] = [
  { label: "Wide", ratios: ["16x9", "16x10"] },
  { label: "Ultrawide", ratios: ["21x9", "32x9", "48x9"] },
  { label: "Portrait", ratios: ["9x16", "10x16"] },
  { label: "Square", ratios: ["1x1", "3x2", "4x3", "5x4"] },
];

/**
 * Wallhaven's fixed color palette (30 colors).
 * Values copied from the Wallhaven public search page (https://wallhaven.cc/search).
 */
export const WALLHAVEN_PALETTE: string[] = [
  "660000",
  "990000",
  "cc0000",
  "cc3333",
  "ea4c88",
  "993399",
  "663399",
  "333399",
  "0066cc",
  "0099cc",
  "66cccc",
  "77cc33",
  "669900",
  "336600",
  "666600",
  "999900",
  "cccc33",
  "cccc99",
  "996633",
  "663300",
  "996600",
  "cc9966",
  "ffcc99",
  "ffffff",
  "cccccc",
  "999999",
  "666666",
  "333333",
  "000000",
];

const DOWNLOADED_IDS_KEY = "wallhaven-downloaded-ids";

function loadDownloadedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(DOWNLOADED_IDS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as string[];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function persistDownloadedIds(ids: Set<string>): void {
  try {
    localStorage.setItem(DOWNLOADED_IDS_KEY, JSON.stringify([...ids]));
  } catch {
    // localStorage unavailable; in-memory fallback is fine
  }
}

const REQUESTS_PER_PAGE_KEY = "wallhaven-requests-per-page";

interface WallhavenFilters {
  query: string;
  categories: Record<WallhavenCategory, boolean>;
  purity: Record<WallhavenPurity, boolean>;
  sorting: WallhavenSorting;
  order: WallhavenOrder;
  topRange: WallhavenTopRange;
  page: number;
  ratios: string[];
  color: string | null;
}

interface CacheEntry {
  data: WallhavenWallpaper[];
  meta: WallhavenSearchMeta;
}

function buildCacheKey(filters: WallhavenFilters): string {
  return JSON.stringify({
    q: filters.query,
    c: filters.categories,
    p: filters.purity,
    s: filters.sorting,
    o: filters.order,
    t: filters.topRange,
    r: filters.ratios,
    col: filters.color,
  });
}

interface WallhavenState {
  filters: WallhavenFilters;
  results: WallhavenWallpaper[];
  meta: WallhavenSearchMeta | null;
  isLoading: boolean;
  error: string | null;
  selectedWallpaper: WallhavenWallpaper | null;
  downloadingIds: Set<string>;

  pageCache: Map<string, Map<number, CacheEntry>>;
  cacheKey: string;

  /** Wallhaven fixes its page size, so larger pages combine several requests. */
  requestsPerPage: number;

  scrollMode: WallhavenScrollMode;
  infiniteResults: WallhavenWallpaper[];
  infiniteHighestPage: number;

  selectedWallpapers: Set<string>;

  batchDownloadProgress: { current: number; total: number } | null;

  /** localStorage-backed Set of wallhaven IDs already downloaded to the gallery. */
  downloadedIds: Set<string>;
  /** When true, already-downloaded cards are filtered from displayResults. */
  hideDownloaded: boolean;
}

interface WallhavenActions {
  setQuery: (query: string) => void;
  toggleCategory: (cat: WallhavenCategory) => void;
  togglePurity: (pur: WallhavenPurity) => void;
  setSorting: (sorting: WallhavenSorting) => void;
  setOrder: (order: WallhavenOrder) => void;
  setTopRange: (topRange: WallhavenTopRange) => void;
  setPage: (page: number) => void;
  setRequestsPerPage: (count: number) => void;
  search: () => Promise<void>;
  loadNextPage: () => Promise<void>;
  selectWallpaper: (wp: WallhavenWallpaper | null) => void;
  downloadToGallery: (
    wp: WallhavenWallpaper,
    opts?: { silent?: boolean },
  ) => Promise<number | null>;
  downloadImportAndSet: (
    wp: WallhavenWallpaper,
    monitor: string,
    mode: MonitorMode,
    monitors?: string[],
  ) => Promise<void>;
  setScrollMode: (mode: WallhavenScrollMode) => void;

  selectOnly: (id: string) => void;
  toggleSelection: (id: string) => void;
  selectAllVisible: () => void;
  clearSelection: () => void;
  downloadSelected: () => Promise<void>;

  /** Toggle a ratio group label in the filter (multi-select). */
  toggleRatio: (label: string) => void;
  /** Set the active color filter (hex without #), or null to clear. */
  setColor: (color: string | null) => void;
  /** Mark a wallhaven ID as downloaded and persist to localStorage. */
  addDownloadedId: (id: string) => void;
  /** Toggle the "hide already-downloaded" toolbar switch. */
  setHideDownloaded: (v: boolean) => void;
}

function buildCategoryString(cats: Record<WallhavenCategory, boolean>): string {
  return `${cats.general ? "1" : "0"}${cats.anime ? "1" : "0"}${cats.people ? "1" : "0"}`;
}

function buildPurityString(pur: Record<WallhavenPurity, boolean>): string {
  return `${pur.sfw ? "1" : "0"}${pur.sketchy ? "1" : "0"}${pur.nsfw ? "1" : "0"}`;
}

function preprocessQuery(query: string): string {
  return query.replace(/#(\S+)/g, "+$1");
}

function buildSearchParams(filters: WallhavenFilters, page: number): Record<string, string> {
  const params: Record<string, string> = {
    categories: buildCategoryString(filters.categories),
    purity: buildPurityString(filters.purity),
    sorting: filters.sorting,
    order: filters.order,
    page: String(page),
  };
  const query = preprocessQuery(filters.query);
  if (query) params.q = query;
  const ratios = filters.ratios.flatMap(
    (label) => WALLHAVEN_RATIO_GROUPS.find((g) => g.label === label)?.ratios ?? [],
  );
  if (ratios.length > 0) params.ratios = ratios.join(",");
  if (filters.sorting === "toplist") params.topRange = filters.topRange;
  if (filters.color) params.colors = filters.color;
  return params;
}

const uniqueById = (wallpapers: WallhavenWallpaper[]) => [
  ...new Map(wallpapers.map((wp) => [wp.id, wp])).values(),
];

const defaultFilters: WallhavenFilters = {
  query: "",
  categories: { general: true, anime: true, people: true },
  purity: { sfw: true, sketchy: false, nsfw: false },
  sorting: "date_added",
  order: "desc",
  topRange: "1M",
  page: 1,
  ratios: [],
  color: null,
};

async function fetchWallhavenDetail(wpId: string): Promise<WallhavenWallpaper | null> {
  try {
    const detail = (await window.API_RENDERER.wallhaven.getWallpaper(wpId)) as {
      data: WallhavenWallpaper;
    };
    return detail.data;
  } catch {
    return null;
  }
}

async function patchImageMetadata(
  imageId: number,
  tags: string[],
  colors: string[],
): Promise<void> {
  try {
    const update: { tags?: string[]; colors?: string[] } = {};
    if (tags.length > 0) update.tags = tags;
    if (colors.length > 0) update.colors = colors;
    if (Object.keys(update).length > 0) {
      await daemonClient.updateImage(imageId, update);
    }
  } catch (err) {
    logger.error("Failed to patch image metadata:", err);
  }
}

async function downloadAndImportWallpaper(wp: WallhavenWallpaper): Promise<number> {
  const detail = await fetchWallhavenDetail(wp.id);
  const tags = detail?.tags?.map((t) => t.name) ?? wp.tags?.map((t) => t.name) ?? [];
  const colors = detail?.colors ?? wp.colors ?? [];

  const tmpPath = await window.API_RENDERER.wallhaven.download(wp.path);

  const importResult = await daemonClient.importImages([tmpPath]);
  const batchId =
    importResult && typeof importResult === "object" && "batch_id" in importResult
      ? (importResult as { batch_id: string }).batch_id
      : null;

  if (!batchId) throw new Error("Import did not return a batch_id");

  return new Promise<number>((resolve, reject) => {
    const timeout = setTimeout(() => {
      dispose?.();
      reject(new Error("Timed out waiting for image processing"));
    }, 30000);

    let dispose: (() => void) | null = null;
    dispose = daemonClient.on("image_processed", (data: unknown) => {
      const payload = data as {
        batch_id: string;
        image?: { id: number };
      };
      if (payload.batch_id === batchId && payload.image?.id) {
        clearTimeout(timeout);
        void patchImageMetadata(payload.image.id, tags, colors);
        dispose?.();
        resolve(payload.image.id);
      }
    });
  });
}

const BATCH_CONCURRENCY = 3;

export const useWallhavenStore = create<WallhavenState & WallhavenActions>()((set, get) => ({
  filters: defaultFilters,
  results: [],
  meta: null,
  isLoading: false,
  error: null,
  selectedWallpaper: null,
  downloadingIds: new Set(),

  pageCache: new Map(),
  cacheKey: buildCacheKey(defaultFilters),

  requestsPerPage: Number(localStorage.getItem(REQUESTS_PER_PAGE_KEY)) || 1,

  scrollMode: "paginated",
  infiniteResults: [],
  infiniteHighestPage: 0,

  selectedWallpapers: new Set(),

  batchDownloadProgress: null,

  downloadedIds: loadDownloadedIds(),
  hideDownloaded: false,

  setQuery: (query) =>
    set((s) => {
      const newFilters = { ...s.filters, query, page: 1 };
      return {
        filters: newFilters,
        cacheKey: buildCacheKey(newFilters),
        infiniteResults: [],
        infiniteHighestPage: 0,
        selectedWallpapers: new Set(),
      };
    }),

  toggleCategory: (cat) =>
    set((s) => {
      const newFilters = {
        ...s.filters,
        categories: {
          ...s.filters.categories,
          [cat]: !s.filters.categories[cat],
        },
        page: 1,
      };
      return {
        filters: newFilters,
        cacheKey: buildCacheKey(newFilters),
        infiniteResults: [],
        infiniteHighestPage: 0,
        selectedWallpapers: new Set(),
      };
    }),

  togglePurity: (pur) =>
    set((s) => {
      const newFilters = {
        ...s.filters,
        purity: {
          ...s.filters.purity,
          [pur]: !s.filters.purity[pur],
        },
        page: 1,
      };
      return {
        filters: newFilters,
        cacheKey: buildCacheKey(newFilters),
        infiniteResults: [],
        infiniteHighestPage: 0,
        selectedWallpapers: new Set(),
      };
    }),

  setSorting: (sorting) =>
    set((s) => {
      const newFilters = { ...s.filters, sorting, page: 1 };
      return {
        filters: newFilters,
        cacheKey: buildCacheKey(newFilters),
        infiniteResults: [],
        infiniteHighestPage: 0,
        selectedWallpapers: new Set(),
      };
    }),

  setOrder: (order) =>
    set((s) => {
      const newFilters = { ...s.filters, order, page: 1 };
      return {
        filters: newFilters,
        cacheKey: buildCacheKey(newFilters),
        infiniteResults: [],
        infiniteHighestPage: 0,
        selectedWallpapers: new Set(),
      };
    }),

  setTopRange: (topRange) =>
    set((s) => {
      const newFilters = { ...s.filters, topRange, page: 1 };
      return {
        filters: newFilters,
        cacheKey: buildCacheKey(newFilters),
        infiniteResults: [],
        infiniteHighestPage: 0,
        selectedWallpapers: new Set(),
      };
    }),

  setPage: (page) => set((s) => ({ filters: { ...s.filters, page } })),

  setRequestsPerPage: (count) => {
    localStorage.setItem(REQUESTS_PER_PAGE_KEY, String(count));
    set((s) => ({
      requestsPerPage: count,
      filters: { ...s.filters, page: 1 },
      selectedWallpapers: new Set(),
    }));
    void get().search();
  },

  search: async () => {
    const { filters, cacheKey, scrollMode, requestsPerPage } = get();
    const requestCount = scrollMode === "infinite" ? 1 : requestsPerPage;
    const firstRequest = (filters.page - 1) * requestCount + 1;

    const fetchCached = async (page: number, seed?: string | null): Promise<CacheEntry> => {
      const cached = get().pageCache.get(cacheKey)?.get(page);
      if (cached) return cached;
      const params = buildSearchParams(filters, page);
      if (seed) params.seed = seed;
      const { data, meta } = (await window.API_RENDERER.wallhaven.search(
        params,
      )) as WallhavenSearchResponse;
      const entry = { data, meta };
      set((s) => {
        const pageCache = new Map(s.pageCache);
        pageCache.set(cacheKey, new Map(pageCache.get(cacheKey)).set(page, entry));
        return { pageCache };
      });
      return entry;
    };

    set({ isLoading: true, error: null });

    try {
      const first = await fetchCached(firstRequest);
      const lastRequest = Math.min(firstRequest + requestCount - 1, first.meta.last_page);
      const otherRequests = Array.from(
        { length: Math.max(0, lastRequest - firstRequest) },
        (_, i) => firstRequest + 1 + i,
      );
      const others = await Promise.all(
        otherRequests.map((page) => fetchCached(page, first.meta.seed)),
      );
      const found = uniqueById([first, ...others].flatMap((entry) => entry.data));

      set((s) => ({
        results: found,
        meta: {
          ...first.meta,
          current_page: filters.page,
          last_page: Math.ceil(first.meta.last_page / requestCount),
        },
        isLoading: false,
        ...(scrollMode === "infinite" && {
          infiniteResults: uniqueById([...s.infiniteResults, ...found]),
          infiniteHighestPage: Math.max(s.infiniteHighestPage, filters.page),
        }),
      }));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Search failed";
      if (get().results.length > 0) useToastStore.getState().addToast(message, "error");
      set({ error: message, isLoading: false });
    }
  },

  loadNextPage: async () => {
    const { meta, isLoading, infiniteHighestPage } = get();
    if (isLoading) return;
    if (meta && infiniteHighestPage >= meta.last_page) return;

    const nextPage = infiniteHighestPage + 1;
    get().setPage(nextPage);
    await get().search();
  },

  selectWallpaper: (wp) => set({ selectedWallpaper: wp }),

  downloadToGallery: async (wp, opts) => {
    const { downloadingIds } = get();
    const fail = (reason: string) => {
      if (!opts?.silent) {
        useToastStore
          .getState()
          .addToast(`Failed to download wallpaper ${wp.id}: ${reason}`, "error");
      }
    };
    if (downloadingIds.has(wp.id)) return null;

    set({ downloadingIds: new Set([...downloadingIds, wp.id]) });

    try {
      const detail = await fetchWallhavenDetail(wp.id);
      const tags = detail?.tags?.map((t) => t.name) ?? wp.tags?.map((t) => t.name) ?? [];
      const colors = detail?.colors ?? wp.colors ?? [];

      const tmpPath = await window.API_RENDERER.wallhaven.download(wp.path);

      const importResult = await daemonClient.importImages([tmpPath]);
      const batchId =
        importResult && typeof importResult === "object" && "batch_id" in importResult
          ? (importResult as { batch_id: string }).batch_id
          : null;

      if (!batchId) {
        fail("import did not start");
        return null;
      }

      return await new Promise<number | null>((resolve) => {
        const timeout = setTimeout(() => {
          dispose?.();
          fail("import timed out");
          resolve(null);
        }, 30000);

        let dispose: (() => void) | null = null;
        dispose = daemonClient.on("image_processed", (data: unknown) => {
          const payload = data as {
            batch_id: string;
            image?: { id: number };
          };
          if (payload.batch_id === batchId && payload.image?.id) {
            clearTimeout(timeout);
            if (tags.length > 0 || colors.length > 0) {
              void patchImageMetadata(payload.image.id, tags, colors);
            }
            dispose?.();
            resolve(payload.image.id);
          }
        });
      });
    } catch (err) {
      logger.error("Wallhaven download failed:", err);
      fail(err instanceof Error ? err.message : "unknown error");
      return null;
    } finally {
      set((s) => {
        const next = new Set(s.downloadingIds);
        next.delete(wp.id);
        return { downloadingIds: next };
      });
    }
  },

  downloadImportAndSet: async (wp, monitor, mode, monitors) => {
    const { downloadingIds } = get();
    if (downloadingIds.has(wp.id)) return;

    set({ downloadingIds: new Set([...downloadingIds, wp.id]) });

    try {
      const imageId = await downloadAndImportWallpaper(wp);
      await daemonClient.setWallpaper(imageId, monitor, mode, monitors);
    } catch (err) {
      logger.error("Wallhaven download+set failed:", err);
      notifyWallpaperApplyFailed(err);
    } finally {
      set((s) => {
        const next = new Set(s.downloadingIds);
        next.delete(wp.id);
        return { downloadingIds: next };
      });
    }
  },

  setScrollMode: (mode) =>
    set((s) => ({
      scrollMode: mode,
      infiniteResults: mode === "infinite" ? [...s.results] : [],
      infiniteHighestPage: mode === "infinite" ? s.filters.page * s.requestsPerPage : 0,
    })),

  selectOnly: (id) => set({ selectedWallpapers: new Set([id]) }),

  toggleSelection: (id) =>
    set((s) => {
      const next = new Set(s.selectedWallpapers);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { selectedWallpapers: next };
    }),

  selectAllVisible: () =>
    set((s) => {
      const items = s.scrollMode === "infinite" ? s.infiniteResults : s.results;
      return {
        selectedWallpapers: new Set(items.map((w) => w.id)),
      };
    }),

  clearSelection: () => set({ selectedWallpapers: new Set() }),

  downloadSelected: async () => {
    const { selectedWallpapers, results, infiniteResults, scrollMode } = get();
    if (selectedWallpapers.size === 0) return;

    const allWallpapers = scrollMode === "infinite" ? infiniteResults : results;
    const toDownload = allWallpapers.filter((w) => selectedWallpapers.has(w.id));
    if (toDownload.length === 0) return;

    set({
      batchDownloadProgress: {
        current: 0,
        total: toDownload.length,
      },
    });

    let completed = 0;
    let succeeded = 0;
    const queue = [...toDownload];

    const worker = async () => {
      while (queue.length > 0) {
        const wp = queue.shift();
        if (!wp) break;
        const id = await get().downloadToGallery(wp, { silent: true });
        if (id !== null) succeeded++;
        completed++;
        set({
          batchDownloadProgress: {
            current: completed,
            total: toDownload.length,
          },
        });
      }
    };

    const workers = Array.from({ length: Math.min(BATCH_CONCURRENCY, toDownload.length) }, () =>
      worker(),
    );
    await Promise.all(workers);

    set({
      batchDownloadProgress: null,
      selectedWallpapers: new Set(),
    });

    const failed = toDownload.length - succeeded;
    useToastStore
      .getState()
      .addToast(
        failed > 0
          ? `Downloaded ${succeeded} of ${toDownload.length} wallpapers; ${failed} failed`
          : `Downloaded ${succeeded} wallpapers`,
        failed > 0 ? "error" : "success",
      );
  },

  toggleRatio: (label) =>
    set((s) => {
      const current = s.filters.ratios;
      const next = current.includes(label)
        ? current.filter((r) => r !== label)
        : [...current, label];
      const newFilters = { ...s.filters, ratios: next, page: 1 };
      return {
        filters: newFilters,
        cacheKey: buildCacheKey(newFilters),
        infiniteResults: [],
        infiniteHighestPage: 0,
        selectedWallpapers: new Set(),
      };
    }),

  setColor: (color) =>
    set((s) => {
      const newFilters = { ...s.filters, color, page: 1 };
      return {
        filters: newFilters,
        cacheKey: buildCacheKey(newFilters),
        infiniteResults: [],
        infiniteHighestPage: 0,
        selectedWallpapers: new Set(),
      };
    }),

  addDownloadedId: (id) =>
    set((s) => {
      const next = new Set(s.downloadedIds);
      next.add(id);
      persistDownloadedIds(next);
      return { downloadedIds: next };
    }),

  setHideDownloaded: (v) => set({ hideDownloaded: v }),
}));

import type { Filters, advancedFilters } from "../types/rendererTypes";

const GALLERY_FILTERS_STORAGE_KEY = "waypaper-gallery-filters";

export const PALETTE_SIMILAR_DELTA_MIN = 4;
export const PALETTE_SIMILAR_DELTA_MAX = 50;

export function clampPaletteDelta(delta: number): number {
  return Math.min(
    PALETTE_SIMILAR_DELTA_MAX,
    Math.max(PALETTE_SIMILAR_DELTA_MIN, Math.round(delta)),
  );
}

function defaultAdvancedFilters(): advancedFilters {
  return {
    resolution: {
      constraint: "all",
      width: 0,
      height: 0,
    },
  };
}

export function defaultGalleryFilters(): Filters {
  return {
    order: "desc",
    type: "id",
    mediaType: "all",
    filterTokens: [],
    advancedFilters: defaultAdvancedFilters(),
    paletteSimilarToId: null,
    paletteSimilarMaxDeltaE: 18,
    hueGroup: null,
  };
}

function normalizeV2(o: Record<string, unknown>): Filters {
  const base = defaultGalleryFilters();
  const f = o as Partial<Filters>;
  const pid = f.paletteSimilarToId;
  const paletteSimilarToId =
    typeof pid === "number" && Number.isFinite(pid) && pid > 0 ? pid : null;
  const paletteSimilarMaxDeltaE = (() => {
    const m = Number(f.paletteSimilarMaxDeltaE);
    return Number.isFinite(m) && m > 0 ? clampPaletteDelta(m) : base.paletteSimilarMaxDeltaE;
  })();
  const hg = f.hueGroup;
  const hueGroup =
    typeof hg === "number" && Number.isInteger(hg) && ((hg >= 0 && hg <= 11) || hg === 99)
      ? hg
      : null;
  return {
    order: f.order === "asc" || f.order === "desc" ? f.order : base.order,
    type: f.type === "name" || f.type === "id" || f.type === "hue" ? f.type : base.type,
    mediaType:
      f.mediaType === "all" ||
      f.mediaType === "image" ||
      f.mediaType === "video" ||
      f.mediaType === "web" ||
      f.mediaType === "gif"
        ? f.mediaType
        : base.mediaType,
    filterTokens: Array.isArray(f.filterTokens)
      ? f.filterTokens.filter((t): t is string => typeof t === "string")
      : base.filterTokens,
    advancedFilters: {
      resolution: {
        constraint:
          f.advancedFilters?.resolution?.constraint === "exact" ||
          f.advancedFilters?.resolution?.constraint === "lessThan" ||
          f.advancedFilters?.resolution?.constraint === "moreThan" ||
          f.advancedFilters?.resolution?.constraint === "all"
            ? f.advancedFilters!.resolution.constraint
            : base.advancedFilters.resolution.constraint,
        width: Number(f.advancedFilters?.resolution?.width) || 0,
        height: Number(f.advancedFilters?.resolution?.height) || 0,
      },
    },
    paletteSimilarToId,
    paletteSimilarMaxDeltaE,
    hueGroup,
  };
}

export function loadGalleryFiltersFromStorage(): Filters {
  try {
    const raw = localStorage.getItem(GALLERY_FILTERS_STORAGE_KEY);
    if (!raw) return defaultGalleryFilters();
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return defaultGalleryFilters();
    return normalizeV2(parsed as Record<string, unknown>);
  } catch {
    return defaultGalleryFilters();
  }
}

export function persistGalleryFilters(filters: Filters): void {
  try {
    localStorage.setItem(GALLERY_FILTERS_STORAGE_KEY, JSON.stringify(filters));
  } catch {
    /* ignore quota */
  }
}

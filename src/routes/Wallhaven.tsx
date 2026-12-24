import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSettingsModalStore } from "@/stores/settingsModalStore";
import { useShallow } from "zustand/react/shallow";
import {
  useWallhavenStore,
  type WallhavenCategory,
  type WallhavenPurity,
  type WallhavenSorting,
  type WallhavenTopRange,
  type WallhavenScrollMode,
  type WallhavenWallpaper,
  WALLHAVEN_RATIO_GROUPS,
  WALLHAVEN_PALETTE,
} from "../stores/wallhavenStore";
import { useSettingsStore } from "../stores/settingsStore";
import { useContextMenuStore } from "../stores/contextMenuStore";
import { useMonitorStore } from "../stores/monitors";
import {
  buildWallhavenCardMenuItems,
  buildWallhavenPageMenuItems,
} from "../utils/wallhavenContextMenuItems";
import { cn } from "../utils/cn";
import { GALLERY_GRID_CLASS } from "../utils/galleryGrid";
import { useGalleryZoom } from "../hooks/useGalleryZoom";
import { Card } from "../components/ui/Card";
import Pagination from "../components/Pagination";
import { useDesignSystemStore } from "../stores/designSystemStore";
import { useGalleryZoomStore } from "../stores/galleryZoomStore";
import { useToastStore } from "../stores/toastStore";
import { daemonClient } from "@/client";
import { computeResolutionMatch, largestMonitor } from "../utils/wallhavenResolutionMatch";

const SORTING_OPTIONS: { value: WallhavenSorting; label: string }[] = [
  { value: "date_added", label: "Date Added" },
  { value: "relevance", label: "Relevance" },
  { value: "random", label: "Random" },
  { value: "views", label: "Views" },
  { value: "favorites", label: "Favorites" },
  { value: "toplist", label: "Top List" },
  { value: "hot", label: "Hot" },
];

const ORDERABLE_SORTINGS: WallhavenSorting[] = ["date_added", "relevance", "views", "favorites"];

const TOP_RANGES: { value: WallhavenTopRange; label: string }[] = [
  { value: "1d", label: "Last Day" },
  { value: "3d", label: "Last 3 Days" },
  { value: "1w", label: "Last Week" },
  { value: "1M", label: "Last Month" },
  { value: "3M", label: "Last 3 Months" },
  { value: "6M", label: "Last 6 Months" },
  { value: "1y", label: "Last Year" },
];

const SELECT_CLASS =
  "select select-sm w-auto shrink-0 rounded-[var(--wp-radius-md)] border-transparent bg-[var(--wp-control)] text-xs font-semibold";

const CATEGORIES: { value: WallhavenCategory; label: string }[] = [
  { value: "general", label: "General" },
  { value: "anime", label: "Anime" },
  { value: "people", label: "People" },
];

const PURITIES: { value: WallhavenPurity; label: string }[] = [
  { value: "sfw", label: "SFW" },
  { value: "sketchy", label: "Sketchy" },
  { value: "nsfw", label: "NSFW" },
];

function WallhavenPage() {
  const config = useSettingsStore((s) => s.config);
  const {
    filters,
    results,
    meta,
    isLoading,
    error,
    downloadingIds,
    scrollMode,
    infiniteResults,
    selectedWallpapers,
    batchDownloadProgress,
    downloadedIds,
    hideDownloaded,
    setQuery,
    toggleCategory,
    togglePurity,
    setSorting,
    setOrder,
    setTopRange,
    setPage,
    search,
    loadNextPage,
    selectWallpaper,
    downloadToGallery,
    setScrollMode,
    selectOnly,
    toggleSelection,
    selectAllVisible,
    clearSelection,
    downloadSelected,
    toggleRatio,
    setColor,
    setHideDownloaded,
  } = useWallhavenStore(
    useShallow((s) => ({
      filters: s.filters,
      results: s.results,
      meta: s.meta,
      isLoading: s.isLoading,
      error: s.error,
      downloadingIds: s.downloadingIds,
      scrollMode: s.scrollMode,
      infiniteResults: s.infiniteResults,
      selectedWallpapers: s.selectedWallpapers,
      batchDownloadProgress: s.batchDownloadProgress,
      downloadedIds: s.downloadedIds,
      hideDownloaded: s.hideDownloaded,
      setQuery: s.setQuery,
      toggleCategory: s.toggleCategory,
      togglePurity: s.togglePurity,
      setSorting: s.setSorting,
      setOrder: s.setOrder,
      setTopRange: s.setTopRange,
      setPage: s.setPage,
      search: s.search,
      loadNextPage: s.loadNextPage,
      selectWallpaper: s.selectWallpaper,
      downloadToGallery: s.downloadToGallery,
      setScrollMode: s.setScrollMode,
      selectOnly: s.selectOnly,
      toggleSelection: s.toggleSelection,
      selectAllVisible: s.selectAllVisible,
      clearSelection: s.clearSelection,
      downloadSelected: s.downloadSelected,
      toggleRatio: s.toggleRatio,
      setColor: s.setColor,
      setHideDownloaded: s.setHideDownloaded,
    })),
  );

  const selectedWallpaper = useWallhavenStore((s) => s.selectedWallpaper);
  const downloadImportAndSet = useWallhavenStore((s) => s.downloadImportAndSet);
  const openMenu = useContextMenuStore((s) => s.open);
  const monitorsList = useMonitorStore((s) => s.monitorsList);
  const monitorSelection = useMonitorStore((s) => s.monitorSelection);

  const apiKey = config?.wallhaven?.api_key ?? "";
  const hasApiKey = apiKey.length > 0;
  const isEnabled = config?.wallhaven?.enabled ?? false;
  const blurNsfw = config?.wallhaven?.blur_nsfw_thumbnails ?? true;

  const configScrollMode = config?.wallhaven?.scroll_mode;
  useEffect(() => {
    if (configScrollMode && configScrollMode !== useWallhavenStore.getState().scrollMode) {
      setScrollMode(configScrollMode);
    }
  }, [configScrollMode, setScrollMode]);

  const [inputValue, setInputValue] = useState(filters.query);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [showColorPopover, setShowColorPopover] = useState(false);
  const colorBtnRef = useRef<HTMLButtonElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  useGalleryZoom(gridRef);

  // Largest monitor for resolution-match badges
  const largestMon = largestMonitor(monitorsList);

  const doSearch = useCallback(
    (page?: number) => {
      if (page !== undefined) setPage(page);
      void search();
    },
    [search, setPage],
  );

  const applyFilter = (change: () => void) => {
    change();
    scrollContainerRef.current?.scrollTo({ top: 0 });
    doSearch(1);
  };

  const goToPage = (page: number) => {
    clearSelection();
    scrollContainerRef.current?.scrollTo({ top: 0 });
    doSearch(page);
  };

  const handleBackgroundPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const isOnScrollbar = e.nativeEvent.offsetX >= e.currentTarget.clientWidth;
    const isOnControl = (e.target as Element).closest("[data-wallhaven-card], button");
    if (e.button === 0 && !isOnScrollbar && !isOnControl) clearSelection();
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    applyFilter(() => setQuery(inputValue));
  };

  useEffect(() => {
    const current = useWallhavenStore.getState();
    if (isEnabled && current.results.length === 0 && !current.isLoading) {
      doSearch();
    }
  }, [isEnabled, doSearch]);

  useEffect(() => {
    if (scrollMode !== "infinite") return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isLoading) {
          void loadNextPage();
        }
      },
      { root: scrollContainerRef.current, rootMargin: "200px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [scrollMode, isLoading, loadNextPage]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (selectedWallpaper) {
          selectWallpaper(null);
          return;
        }
        if (selectedWallpapers.size > 0) {
          clearSelection();
          return;
        }
      }

      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === "a" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        selectAllVisible();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [
    selectAllVisible,
    clearSelection,
    selectedWallpaper,
    selectWallpaper,
    selectedWallpapers.size,
  ]);

  // Back-to-top visibility tracking for infinite scroll mode
  useEffect(() => {
    if (scrollMode !== "infinite") {
      setShowBackToTop(false);
      return;
    }
    const el = scrollContainerRef.current;
    if (!el) return;
    let rafId: number | null = null;
    const onScroll = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        setShowBackToTop(el.scrollTop > el.clientHeight);
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [scrollMode]);

  const handlePageContextMenu = (e: React.MouseEvent) => {
    openMenu(e, buildWallhavenPageMenuItems(selectedWallpapers.size));
  };

  if (!isEnabled) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 px-6 text-center">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="size-12"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
          style={{ color: "var(--wp-text-faint)" }}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
          />
        </svg>
        <h3 className="text-base font-semibold">Wallhaven is disabled</h3>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => useSettingsModalStore.getState().openModal("wallhaven")}
        >
          Open Wallhaven settings
        </button>
      </div>
    );
  }

  const rawDisplayResults = scrollMode === "infinite" ? infiniteResults : results;
  const displayResults = hideDownloaded
    ? rawDisplayResults.filter((wp) => !downloadedIds.has(wp.id))
    : rawDisplayResults;

  const handleScrollModeToggle = () => {
    const newMode: WallhavenScrollMode = scrollMode === "paginated" ? "infinite" : "paginated";
    setScrollMode(newMode);
    void daemonClient.updateConfigSection("wallhaven", {
      scroll_mode: newMode,
    });
    if (newMode === "paginated") {
      doSearch(1);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-stage">
      <section className="neo-filters-strip shrink-0 border-b border-base-content/10 bg-chrome px-4 pt-3 pb-2">
        <div className="mx-auto flex w-full max-w-[90rem] flex-wrap items-center justify-center gap-x-3 gap-y-3">
          <div className="flex min-w-0 flex-wrap items-center justify-center gap-2">
            <PillGroup label="Category">
              {CATEGORIES.map(({ value, label }) => (
                <Pill
                  key={value}
                  isActive={filters.categories[value]}
                  onClick={() => applyFilter(() => toggleCategory(value))}
                >
                  {label}
                </Pill>
              ))}
            </PillGroup>
            <PillGroup label="Purity">
              {PURITIES.filter(({ value }) => value !== "nsfw" || hasApiKey).map(
                ({ value, label }) => (
                  <Pill
                    key={value}
                    isActive={filters.purity[value]}
                    onClick={() => applyFilter(() => togglePurity(value))}
                  >
                    {label}
                  </Pill>
                ),
              )}
            </PillGroup>
            <PillGroup label="Aspect ratio">
              {WALLHAVEN_RATIO_GROUPS.map(({ label }) => (
                <Pill
                  key={label}
                  isActive={filters.ratios.includes(label)}
                  onClick={() => applyFilter(() => toggleRatio(label))}
                >
                  {label}
                </Pill>
              ))}
            </PillGroup>
          </div>

          <div className="flex min-w-0 flex-[1_1_44rem] flex-wrap items-center justify-center gap-2">
            <select
              aria-label="Sort"
              className={SELECT_CLASS}
              value={filters.sorting}
              onChange={(e) => {
                const sorting = e.target.value as WallhavenSorting;
                applyFilter(() => setSorting(sorting));
              }}
            >
              {SORTING_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>

            {ORDERABLE_SORTINGS.includes(filters.sorting) && (
              <button
                type="button"
                className="btn btn-sm btn-square btn-control rounded-[var(--wp-radius-md)]"
                aria-label={filters.order === "desc" ? "Descending" : "Ascending"}
                title={filters.order === "desc" ? "Descending" : "Ascending"}
                onClick={() =>
                  applyFilter(() => setOrder(filters.order === "desc" ? "asc" : "desc"))
                }
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={cn("size-4", filters.order === "asc" && "rotate-180")}
                  aria-hidden="true"
                >
                  <path d="M12 5v14M6 13l6 6 6-6" />
                </svg>
              </button>
            )}

            {filters.sorting === "toplist" && (
              <select
                aria-label="Top list period"
                className={SELECT_CLASS}
                value={filters.topRange}
                onChange={(e) => {
                  const topRange = e.target.value as WallhavenTopRange;
                  applyFilter(() => setTopRange(topRange));
                }}
              >
                {TOP_RANGES.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            )}

            <div className="flex shrink-0 items-center">
              <button
                ref={colorBtnRef}
                type="button"
                className="btn btn-sm btn-square btn-control rounded-[var(--wp-radius-md)]"
                onClick={() => setShowColorPopover((v) => !v)}
                aria-label="Color"
                title="Color"
                aria-expanded={showColorPopover}
              >
                {filters.color ? (
                  <span
                    className="size-4 rounded-full border border-base-content/20"
                    style={{ backgroundColor: `#${filters.color}` }}
                  />
                ) : (
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="size-4"
                    aria-hidden="true"
                  >
                    <path d="M12 21a9 9 0 1 1 9-9c0 2-1.5 3-3 3h-2a2 2 0 0 0-2 2c0 .5.2 1 .5 1.4.3.4.5.9.5 1.4A2.2 2.2 0 0 1 12 21Z" />
                    <circle cx="7.5" cy="10.5" r=".8" fill="currentColor" />
                    <circle cx="12" cy="7.5" r=".8" fill="currentColor" />
                    <circle cx="16.5" cy="10.5" r=".8" fill="currentColor" />
                  </svg>
                )}
              </button>
              {filters.color && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm btn-square rounded-[var(--wp-radius-md)]"
                  onClick={() => applyFilter(() => setColor(null))}
                  aria-label="Clear color"
                >
                  <CloseIcon />
                </button>
              )}
            </div>
            {showColorPopover && (
              <ColorPalettePopover
                activeColor={filters.color}
                anchorRef={colorBtnRef}
                onSelect={(hex) => {
                  setShowColorPopover(false);
                  applyFilter(() => setColor(hex));
                }}
                onClose={() => setShowColorPopover(false)}
              />
            )}

            <form
              onSubmit={handleSearchSubmit}
              className="neo-rs-control-wrapper flex min-h-10 min-w-0 flex-[1_1_10rem] items-center rounded-[var(--wp-radius-lg)] border border-base-content/15 bg-stage focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-1 focus-within:ring-offset-base-100"
            >
              <svg
                className="neo-search-inline-icon ml-3 size-4 shrink-0 text-faint"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z"
                />
              </svg>
              <input
                type="text"
                aria-label="Search Wallhaven"
                className="min-w-0 flex-1 bg-transparent px-2 [font-family:inherit]! text-sm outline-none placeholder:text-faint"
                placeholder="Search Wallhaven…"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
              />
              {inputValue && (
                <button
                  type="button"
                  aria-label="Clear search"
                  className="neo-search-action mr-2 flex size-7 shrink-0 items-center justify-center rounded-[var(--wp-radius-sm)] text-faint transition-colors duration-100 hover:bg-base-content/8 hover:text-base-content"
                  onClick={() => {
                    setInputValue("");
                    applyFilter(() => setQuery(""));
                  }}
                >
                  <CloseIcon />
                </button>
              )}
            </form>

            <PillGroup label="Results">
              <Pill
                isActive={scrollMode === "paginated"}
                onClick={() => scrollMode !== "paginated" && handleScrollModeToggle()}
              >
                Pages
              </Pill>
              <Pill
                isActive={scrollMode === "infinite"}
                onClick={() => scrollMode !== "infinite" && handleScrollModeToggle()}
              >
                Infinite
              </Pill>
            </PillGroup>
            <button
              type="button"
              aria-pressed={hideDownloaded}
              className={cn(PILL_CLASS, hideDownloaded ? "btn-primary" : "btn-control")}
              onClick={() => setHideDownloaded(!hideDownloaded)}
            >
              Hide saved
            </button>
          </div>
        </div>
      </section>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollContainerRef}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scrollbar-thin scrollbar-track-transparent scrollbar-thumb-base-300 scrollbar-thumb-rounded-sm p-[length:var(--wp-gallery-scroll-padding)]"
          style={{ scrollbarGutter: "stable" }}
          onContextMenu={handlePageContextMenu}
          onPointerDown={handleBackgroundPointerDown}
        >
          {isLoading && displayResults.length === 0 ? (
            <div className="flex items-center justify-center h-full">
              <span className="loading loading-spinner loading-lg" />
            </div>
          ) : error && displayResults.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full gap-3 px-6 text-center">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="size-12"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
                style={{ color: "var(--wp-text-faint)" }}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"
                />
              </svg>
              <h3 className="text-base font-semibold">Couldn&apos;t reach Wallhaven</h3>
              <p className="text-sm max-w-md" style={{ color: "var(--wp-text-muted)" }}>
                {error}
              </p>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => doSearch()}>
                Retry
              </button>
            </div>
          ) : displayResults.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full gap-3 px-6 text-center">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="size-12"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
                style={{ color: "var(--wp-text-faint)" }}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 15.803 7.5 7.5 0 0016.803 15.803z"
                />
              </svg>
              <h3 className="text-base font-semibold">No wallpapers found</h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  const cats = filters.categories;
                  if (!cats.general) toggleCategory("general");
                  if (!cats.anime) toggleCategory("anime");
                  if (!cats.people) toggleCategory("people");
                  const pur = filters.purity;
                  if (!pur.sfw) togglePurity("sfw");
                  if (pur.sketchy) togglePurity("sketchy");
                  if (pur.nsfw) togglePurity("nsfw");
                  applyFilter(() => setSorting("date_added"));
                }}
              >
                Reset filters
              </button>
            </div>
          ) : (
            <>
              <div
                ref={gridRef}
                className={cn(
                  GALLERY_GRID_CLASS,
                  "transition-opacity",
                  isLoading && scrollMode === "paginated" && "opacity-50",
                )}
              >
                {displayResults.map((wp) => (
                  <WallhavenCard
                    key={wp.id}
                    wp={wp}
                    isDownloading={downloadingIds.has(wp.id)}
                    isDownloaded={downloadedIds.has(wp.id)}
                    isSelected={selectedWallpapers.has(wp.id)}
                    selectedCount={selectedWallpapers.size}
                    monitors={monitorsList}
                    monitorSelection={monitorSelection}
                    largestMonitor={largestMon}
                    blurNsfw={blurNsfw}
                    onSelect={() => selectOnly(wp.id)}
                    onToggleSelection={() => toggleSelection(wp.id)}
                    onOpenDetail={() => selectWallpaper(wp)}
                    onDownload={async () => {
                      const imageId = await downloadToGallery(wp);
                      if (imageId !== null) {
                        useWallhavenStore.getState().addDownloadedId(wp.id);
                        useToastStore.getState().addToast("Added to gallery", "success", 3000);
                      }
                    }}
                    onSet={(monitor, mode) => void downloadImportAndSet(wp, monitor, mode)}
                    onApply={() => {
                      const monitor =
                        (monitorSelection.selectedMonitors.length === 1
                          ? monitorSelection.selectedMonitors[0]
                          : undefined) ?? "*";
                      void downloadImportAndSet(wp, monitor, monitorSelection.mode);
                    }}
                  />
                ))}
              </div>
              {scrollMode === "infinite" && (
                <div ref={sentinelRef} className="flex justify-center py-4">
                  {isLoading && <span className="loading loading-spinner loading-md" />}
                </div>
              )}
            </>
          )}
        </div>

        {selectedWallpapers.size > 0 && (
          <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-[var(--wp-radius-lg)] border-[length:var(--wp-border-w)] border-[var(--wp-border-color)] bg-base-100 py-1.5 pr-1.5 pl-4 shadow-[var(--wp-elev-3)] animate-fade-in">
            <span className="text-sm font-medium whitespace-nowrap tabular-nums">
              {selectedWallpapers.size} selected
            </span>
            <button
              type="button"
              className="btn btn-sm btn-primary rounded-[var(--wp-radius-md)] tabular-nums"
              onClick={() => void downloadSelected()}
              disabled={batchDownloadProgress !== null}
            >
              {batchDownloadProgress
                ? `Downloading ${batchDownloadProgress.current}/${batchDownloadProgress.total}`
                : "Download"}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost btn-square rounded-[var(--wp-radius-md)]"
              onClick={clearSelection}
              aria-label="Clear selection"
            >
              <CloseIcon />
            </button>
          </div>
        )}

        {showBackToTop && scrollMode === "infinite" && (
          <button
            type="button"
            aria-label="Back to top"
            className="btn btn-circle btn-control absolute right-6 bottom-3 z-20 shadow-[var(--wp-elev-2)] animate-fade-in"
            onClick={() => scrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" })}
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="size-5" aria-hidden="true">
              <path
                fillRule="evenodd"
                d="M10 17a.75.75 0 01-.75-.75V5.612L5.29 9.77a.75.75 0 01-1.08-1.04l5.25-5.5a.75.75 0 011.08 0l5.25 5.5a.75.75 0 11-1.08 1.04l-3.96-4.158V16.25A.75.75 0 0110 17z"
                clipRule="evenodd"
              />
            </svg>
          </button>
        )}
      </div>

      {scrollMode === "paginated" && meta && meta.last_page > 1 && (
        <div className="neo-bottom-dock relative shrink-0 px-3 py-1">
          <Pagination
            label="Wallhaven pages"
            currentPage={meta.current_page}
            totalPages={meta.last_page}
            onPageChange={goToPage}
          />
          <span className="absolute inset-y-0 right-6 hidden items-center text-xs tabular-nums text-faint md:flex">
            {meta.total.toLocaleString()} wallpapers
          </span>
        </div>
      )}

      {/* Detail Modal */}
      {selectedWallpaper && (
        <WallhavenDetailModal
          wp={selectedWallpaper}
          isDownloading={downloadingIds.has(selectedWallpaper.id)}
          monitors={monitorsList}
          monitorSelection={monitorSelection}
          largestMonitor={largestMon}
          onClose={() => selectWallpaper(null)}
          onDownload={async () => {
            const imageId = await downloadToGallery(selectedWallpaper);
            if (imageId !== null) {
              useWallhavenStore.getState().addDownloadedId(selectedWallpaper.id);
              useToastStore.getState().addToast("Added to gallery", "success", 3000);
            }
          }}
          onSet={(monitor, mode) => void downloadImportAndSet(selectedWallpaper, monitor, mode)}
          onTagClick={(tagName) => {
            const current = useWallhavenStore.getState().filters.query;
            const token = `#${tagName}`;
            const alreadyPresent = current
              .split(/\s+/)
              .some((t) => t.toLowerCase() === token.toLowerCase());
            if (!alreadyPresent) {
              const newQuery = current.trim() ? `${current.trim()} ${token}` : token;
              setQuery(newQuery);
              setInputValue(newQuery);
            }
            selectWallpaper(null);
            setTimeout(() => doSearch(1), 0);
          }}
        />
      )}
    </div>
  );
}

const PILL_CLASS = "btn btn-sm text-xs rounded-[var(--wp-radius-md)]";

function PillGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex flex-wrap justify-center gap-0.5 rounded-[var(--wp-radius-lg)] bg-stage p-1"
    >
      {children}
    </div>
  );
}

function Pill({
  isActive,
  onClick,
  children,
}: {
  isActive: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={isActive}
      className={cn(PILL_CLASS, isActive ? "btn-primary" : "btn-ghost text-base-content")}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function CloseIcon() {
  return (
    <svg
      className="size-3.5"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2.5}
        d="M6 18 18 6M6 6l12 12"
      />
    </svg>
  );
}

/** Clamp a popover to stay within the viewport with a safety margin. */
function clampSetPopoverPosition(anchor: DOMRect, popoverW: number, popoverH: number) {
  const margin = 8;
  let left = anchor.right - popoverW;
  let top = anchor.top - popoverH - 4;

  left = Math.max(margin, Math.min(left, window.innerWidth - popoverW - margin));
  if (top < margin) {
    top = anchor.bottom + 4;
  }
  top = Math.max(margin, Math.min(top, window.innerHeight - popoverH - margin));

  return { left, top };
}

/** Inline SVG download icon (lucide-style: tray with arrow down, 14 × 14). */
function DownloadIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 15V3" />
      <path d="m8 11 4 4 4-4" />
      <path d="M3 19h18" />
      <path d="M3 15v4h18v-4" />
    </svg>
  );
}

/** Popover listing Set options (Clone all / Extend all / per-monitor). */
function SetPopover({
  monitors,
  anchorRef,
  onSet,
  onClose,
}: {
  monitors: import("../../electron/daemon-go-types").Monitor[];
  anchorRef: React.RefObject<HTMLButtonElement | null>;
  onSet: (monitor: string, mode: import("../../electron/daemon-go-types").MonitorMode) => void;
  onClose: () => void;
}) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const popover = popoverRef.current;
    if (!anchor || !popover) return;
    const anchorRect = anchor.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = popover;
    setPos(clampSetPopoverPosition(anchorRect, w, h));
  }, [anchorRef]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={popoverRef}
      className="fixed z-[200] min-w-[160px] rounded-[var(--wp-radius-sm)] border border-base-300 bg-base-100 shadow-[var(--wp-elev-2,none)] py-1 text-sm"
      style={pos ? { left: pos.left, top: pos.top } : { opacity: 0, left: -9999, top: -9999 }}
    >
      <button
        type="button"
        className="w-full text-left px-3 py-1.5 hover:bg-base-200 transition-colors"
        onClick={() => {
          onSet("*", "clone");
          onClose();
        }}
      >
        Clone across all
      </button>
      <button
        type="button"
        className="w-full text-left px-3 py-1.5 hover:bg-base-200 transition-colors"
        onClick={() => {
          onSet("*", "extend");
          onClose();
        }}
      >
        Extend across all
      </button>
      {monitors.length > 0 && (
        <div className="my-1 border-t" style={{ borderColor: "var(--wp-hairline)" }} />
      )}
      {monitors.map((m) => (
        <button
          key={m.name}
          type="button"
          className="w-full text-left px-3 py-1.5 hover:bg-base-200 transition-colors"
          onClick={() => {
            onSet(m.name, "individual");
            onClose();
          }}
        >
          On {m.name}
        </button>
      ))}
    </div>,
    document.body,
  );
}

/** Color palette popover for the color filter (feature 5). */
function ColorPalettePopover({
  activeColor,
  anchorRef,
  onSelect,
  onClose,
}: {
  activeColor: string | null;
  anchorRef: React.RefObject<HTMLButtonElement | null>;
  onSelect: (hex: string) => void;
  onClose: () => void;
}) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const popover = popoverRef.current;
    if (!anchor || !popover) return;
    const anchorRect = anchor.getBoundingClientRect();
    const pw = popover.offsetWidth;
    const ph = popover.offsetHeight;
    const margin = 8;
    let left = anchorRect.left;
    let top = anchorRect.bottom + 4;
    left = Math.max(margin, Math.min(left, window.innerWidth - pw - margin));
    if (top + ph > window.innerHeight - margin) {
      top = anchorRect.top - ph - 4;
    }
    setPos({ left, top });
  }, [anchorRef]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={popoverRef}
      className="fixed z-[200] p-2 rounded-[var(--wp-radius-sm)] border border-base-300 bg-base-100 shadow-[var(--wp-elev-2,none)]"
      style={pos ? { left: pos.left, top: pos.top } : { opacity: 0, left: -9999, top: -9999 }}
    >
      <div className="grid gap-1" style={{ gridTemplateColumns: "repeat(6, 1.5rem)" }}>
        {WALLHAVEN_PALETTE.map((hex) => (
          <button
            key={hex}
            type="button"
            className="size-6 rounded-sm border transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-primary"
            style={{
              backgroundColor: `#${hex}`,
              borderColor:
                activeColor === hex
                  ? "var(--p, oklch(55.8% 0.288 302.31))"
                  : "var(--wp-border-color)",
              outline:
                activeColor === hex ? "2px solid var(--p, oklch(55.8% 0.288 302.31))" : "none",
              outlineOffset: "1px",
            }}
            onClick={() => onSelect(hex)}
            title={`#${hex}`}
            aria-label={`Select color #${hex}`}
          />
        ))}
      </div>
    </div>,
    document.body,
  );
}

function WallhavenCard({
  wp,
  isDownloading,
  isDownloaded,
  isSelected,
  selectedCount,
  monitors,
  monitorSelection,
  largestMonitor: largestMon,
  blurNsfw,
  onSelect,
  onToggleSelection,
  onOpenDetail,
  onDownload,
  onSet,
  onApply,
}: {
  wp: WallhavenWallpaper;
  isDownloading: boolean;
  isDownloaded: boolean;
  isSelected: boolean;
  selectedCount: number;
  monitors: import("../../electron/daemon-go-types").Monitor[];
  monitorSelection: import("../stores/monitors").MonitorSelection;
  largestMonitor: import("../../electron/daemon-go-types").Monitor | null;
  blurNsfw: boolean;
  onSelect: () => void;
  onToggleSelection: () => void;
  onOpenDetail: () => void;
  onDownload: () => void;
  onSet: (monitor: string, mode: import("../../electron/daemon-go-types").MonitorMode) => void;
  onApply: () => void;
}) {
  const openMenu = useContextMenuStore((s) => s.open);
  const setButtonRef = useRef<HTMLButtonElement>(null);
  const [showSetPopover, setShowSetPopover] = useState(false);

  const thumbSizes = useGalleryZoomStore((s) => `calc(max(12rem, 14vw) * ${s.zoom * 1.25})`);
  const isPolaroid = useDesignSystemStore(
    (s) => s.designMode === "neobrutalist" && s.neoConfig.polaroidCards,
  );

  const handleClick = (e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey) onToggleSelection();
    else onSelect();
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    if (!isSelected) onSelect();
    openMenu(e, buildWallhavenCardMenuItems(wp, isSelected ? selectedCount : 1, monitors));
  };

  const handleSetClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const selectedMonitors = monitorSelection.selectedMonitors;
    if (monitors.length <= 1 || selectedMonitors.length === 1) {
      const monitor = selectedMonitors.length === 1 ? selectedMonitors[0] : "*";
      onSet(monitor ?? "*", monitorSelection.mode);
    } else {
      setShowSetPopover((v) => !v);
    }
  };

  const resMatch = largestMon ? computeResolutionMatch(wp.resolution, largestMon) : null;
  const isNsfw = wp.purity === "nsfw";
  const isBusy = isDownloading || showSetPopover;

  const image = (
    <img
      src={wp.thumbs.small}
      srcSet={`${wp.thumbs.small} 300w, ${wp.thumbs.large} 432w`}
      sizes={thumbSizes}
      alt=""
      draggable={false}
      loading="lazy"
      decoding="async"
      className={cn(
        "block aspect-[3/2] h-auto w-full object-cover transition-[transform,filter] duration-300",
        !isPolaroid && "rounded-[var(--wp-radius-md)] group-hover:scale-105",
        isNsfw && blurNsfw && "blur-lg group-hover:blur-none group-has-[:focus-visible]:blur-none",
      )}
    />
  );

  const actions = (
    <div
      className={cn(
        "flex shrink-0 items-center gap-1 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-has-[:focus-visible]:pointer-events-auto group-has-[:focus-visible]:opacity-100",
        !isBusy && "pointer-events-none opacity-0",
      )}
    >
      <button
        ref={setButtonRef}
        type="button"
        className="btn btn-xs btn-primary"
        disabled={isDownloading}
        onClick={handleSetClick}
        aria-label="Set wallpaper"
      >
        {isDownloading ? <span className="loading loading-spinner loading-xs" /> : "Set"}
      </button>
      <button
        type="button"
        className={cn(
          "btn btn-xs btn-square btn-ghost",
          !isPolaroid && "text-base-100 hover:text-base-content",
        )}
        disabled={isDownloading}
        onClick={(e) => {
          e.stopPropagation();
          onDownload();
        }}
        aria-label="Download to gallery"
        title="Download to gallery"
      >
        <DownloadIcon />
      </button>
    </div>
  );

  const fit = resMatch && (
    <span
      className={cn(
        "badge badge-xs opacity-0 transition-opacity group-hover:opacity-100 group-has-[:focus-visible]:opacity-100",
        resMatch.badgeClass,
      )}
    >
      {resMatch.label}
    </span>
  );

  return (
    <>
      <Card
        elevation={0}
        polaroid={isPolaroid}
        data-wallhaven-card=""
        className={cn(
          "group relative w-full animate-fade-in [contain-intrinsic-size:auto_240px] [content-visibility:auto]",
          isPolaroid ? "neo-polaroid" : "overflow-hidden rounded-[var(--wp-radius-md)]",
        )}
        onClick={handleClick}
        onContextMenu={handleContextMenu}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenDetail();
          }}
          className="card-scaled btn btn-ghost btn-xs btn-square absolute top-2 left-2 z-20 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 group-has-[:focus-visible]:opacity-100"
          aria-label="Details"
          title="Details"
        >
          <svg viewBox="0 0 20 20" fill="currentColor" className="size-4" aria-hidden="true">
            <path
              fillRule="evenodd"
              d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a.75.75 0 000 1.5h.253a.25.25 0 01.244.304l-.459 2.066A1.75 1.75 0 0010.747 15H11a.75.75 0 000-1.5h-.253a.25.25 0 01-.244-.304l.459-2.066A1.75 1.75 0 009.253 9H9z"
              clipRule="evenodd"
            />
          </svg>
        </button>

        <div className="card-scaled pointer-events-none absolute top-2 right-2 z-20 flex items-center gap-1">
          {fit}
          {isNsfw && <span className="badge badge-xs badge-error">NSFW</span>}
          {isDownloaded && (
            <span
              role="img"
              aria-label="In gallery"
              className="flex size-5 items-center justify-center rounded-full bg-primary text-primary-content"
            >
              <svg viewBox="0 0 16 16" fill="currentColor" className="size-3.5" aria-hidden="true">
                <path
                  fillRule="evenodd"
                  d="M12.416 3.376a.75.75 0 0 1 .208 1.04l-5 7.5a.75.75 0 0 1-1.154.114l-3-3a.75.75 0 0 1 1.06-1.06l2.353 2.353 4.493-6.74a.75.75 0 0 1 1.04-.207Z"
                  clipRule="evenodd"
                />
              </svg>
            </span>
          )}
        </div>

        <div
          role="button"
          tabIndex={0}
          aria-label={`Set Wallhaven ${wp.id} as wallpaper`}
          onDoubleClick={onApply}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onApply();
            }
          }}
          className="relative w-full cursor-pointer rounded-[inherit] -outline-offset-2"
        >
          {isPolaroid ? <div className="neo-polaroid-image">{image}</div> : image}
        </div>

        {isPolaroid ? (
          <div className="neo-polaroid-caption card-scaled relative z-20 flex min-h-14 items-center gap-2">
            <p className="neo-polaroid-name flex-1">{wp.resolution}</p>
            {actions}
          </div>
        ) : (
          <div
            className={cn(
              "card-scaled pointer-events-none absolute bottom-0 z-20 flex w-full items-center gap-2 bg-base-content/75 p-2 text-base-100 transition-opacity duration-300 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100",
              !isBusy && "opacity-0",
            )}
          >
            <span className="flex-1 truncate text-sm font-medium tabular-nums">
              {wp.resolution}
            </span>
            {actions}
          </div>
        )}

        <div
          data-selected={isSelected}
          className={
            isPolaroid
              ? "neo-polaroid-overlay"
              : "pointer-events-none absolute inset-0 z-10 bg-primary opacity-0 transition-opacity data-[selected=true]:opacity-45"
          }
          aria-hidden="true"
        />
      </Card>
      {showSetPopover && (
        <SetPopover
          monitors={monitors}
          anchorRef={setButtonRef}
          onSet={onSet}
          onClose={() => setShowSetPopover(false)}
        />
      )}
    </>
  );
}

function WallhavenDetailModal({
  wp,
  isDownloading,
  monitors,
  monitorSelection,
  largestMonitor: largestMon,
  onClose,
  onDownload,
  onSet,
  onTagClick,
}: {
  wp: WallhavenWallpaper;
  isDownloading: boolean;
  monitors: import("../../electron/daemon-go-types").Monitor[];
  monitorSelection: import("../stores/monitors").MonitorSelection;
  largestMonitor: import("../../electron/daemon-go-types").Monitor | null;
  onClose: () => void;
  onDownload: () => void;
  onSet: (monitor: string, mode: import("../../electron/daemon-go-types").MonitorMode) => void;
  onTagClick: (tagName: string) => void;
}) {
  const [showAllTags, setShowAllTags] = useState(false);
  const [showModalSetPopover, setShowModalSetPopover] = useState(false);
  const modalSetButtonRef = useRef<HTMLButtonElement>(null);
  const visibleTags = wp.tags ? (showAllTags ? wp.tags : wp.tags.slice(0, 10)) : [];
  const resMatch = largestMon ? computeResolutionMatch(wp.resolution, largestMon) : null;

  const handleModalSetClick = () => {
    const selectedMonitors = monitorSelection.selectedMonitors;
    if (monitors.length <= 1 || selectedMonitors.length === 1) {
      const monitor = selectedMonitors.length === 1 ? selectedMonitors[0] : "*";
      onSet(monitor ?? "*", monitorSelection.mode);
    } else {
      setShowModalSetPopover((v) => !v);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-black/70 backdrop-blur-sm"
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " " || e.key === "Escape") {
          e.preventDefault();
          onClose();
        }
      }}
      role="button"
      tabIndex={0}
      aria-label="Close modal"
    >
      {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions,jsx-a11y/click-events-have-key-events -- stopPropagation guard for modal content so backdrop click doesn't trigger */}
      <div
        className="bg-base-100 max-w-7xl w-[96vw] max-h-[94vh] flex flex-col overflow-hidden rounded-[var(--wp-radius-md)] border-[var(--wp-border-w)] border-[var(--wp-border-color)] shadow-[var(--wp-elev-2,none)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex-1 min-h-0 overflow-hidden bg-base-200 flex items-center justify-center">
          <img
            src={wp.path}
            alt={`Wallhaven ${wp.id}`}
            className="size-full object-contain"
            loading="eager"
          />
        </div>

        {/* Footer — 12-col grid at md+, stacks below */}
        <div
          className="shrink-0 p-4 grid grid-cols-1 md:grid-cols-12 gap-4 border-t"
          style={{ borderColor: "var(--wp-hairline)" }}
        >
          {/* Left 8 cols: metadata + colors + tags */}
          <div className="md:col-span-8 flex flex-col gap-2 min-w-0">
            <h3 className="text-base font-semibold truncate">Wallhaven #{wp.id}</h3>

            {/* Metadata definition list */}
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-sm">
              <dt
                className="text-xs uppercase tracking-wide shrink-0"
                style={{ color: "var(--wp-text-faint)" }}
              >
                Resolution
              </dt>
              <dd className="font-mono flex items-center gap-1.5 flex-wrap">
                {wp.resolution}
                {resMatch && (
                  <span className={cn("badge badge-xs", resMatch.badgeClass)}>
                    {resMatch.label}
                  </span>
                )}
              </dd>

              <dt
                className="text-xs uppercase tracking-wide shrink-0"
                style={{ color: "var(--wp-text-faint)" }}
              >
                Size
              </dt>
              <dd>{(wp.file_size / 1024 / 1024).toFixed(1)} MB</dd>

              <dt
                className="text-xs uppercase tracking-wide shrink-0"
                style={{ color: "var(--wp-text-faint)" }}
              >
                Format
              </dt>
              <dd>{wp.file_type.split("/")[1]?.toUpperCase()}</dd>

              <dt
                className="text-xs uppercase tracking-wide shrink-0"
                style={{ color: "var(--wp-text-faint)" }}
              >
                Category
              </dt>
              <dd className="capitalize">
                {wp.category} · {wp.purity}
              </dd>

              <dt
                className="text-xs uppercase tracking-wide shrink-0"
                style={{ color: "var(--wp-text-faint)" }}
              >
                Favorites
              </dt>
              <dd>{wp.favorites}</dd>

              <dt
                className="text-xs uppercase tracking-wide shrink-0"
                style={{ color: "var(--wp-text-faint)" }}
              >
                Views
              </dt>
              <dd>{wp.views.toLocaleString()}</dd>
            </dl>

            {/* Colors */}
            {wp.colors && wp.colors.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="text-xs uppercase tracking-wide shrink-0"
                  style={{ color: "var(--wp-text-faint)" }}
                >
                  Colors
                </span>
                <div className="flex gap-1.5 flex-wrap">
                  {wp.colors.map((c) => (
                    <div
                      key={c}
                      className="size-6 rounded-sm"
                      style={{
                        backgroundColor: c,
                        border: "1px solid var(--wp-border-color)",
                      }}
                      title={c}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Tags — clickable to append #tag to query (feature 2) */}
            {wp.tags && wp.tags.length > 0 && (
              <div className="flex flex-wrap gap-1 items-center">
                {visibleTags.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="badge badge-xs badge-outline cursor-pointer hover:bg-primary/10 hover:border-primary transition-colors"
                    onClick={() => onTagClick(t.name)}
                    title={`Search for #${t.name}`}
                  >
                    {t.name}
                  </button>
                ))}
                {!showAllTags && wp.tags.length > 10 && (
                  <button
                    type="button"
                    className="badge badge-xs badge-ghost cursor-pointer hover:badge-primary"
                    onClick={() => setShowAllTags(true)}
                  >
                    +{wp.tags.length - 10} more
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Right 4 cols: action stack */}
          <div className="md:col-span-4 flex flex-col gap-2 md:items-stretch justify-start">
            <button
              ref={modalSetButtonRef}
              type="button"
              className={cn(
                "btn btn-primary",
                (isDownloading || monitors.length === 0) && "btn-disabled",
              )}
              onClick={handleModalSetClick}
              title={monitors.length === 0 ? "No monitors detected" : undefined}
            >
              {isDownloading ? (
                <>
                  <span className="loading loading-spinner loading-xs" /> Downloading…
                </>
              ) : (
                "Set on…"
              )}
            </button>
            <button
              type="button"
              className={cn("btn btn-outline", isDownloading && "btn-disabled")}
              onClick={onDownload}
            >
              {isDownloading ? (
                <>
                  <span className="loading loading-spinner loading-xs" /> Downloading…
                </>
              ) : (
                "Download to Gallery"
              )}
            </button>
            <a
              href={wp.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm btn-ghost"
            >
              Open on Wallhaven
            </a>
            <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
      {showModalSetPopover && (
        <SetPopover
          monitors={monitors}
          anchorRef={modalSetButtonRef}
          onSet={onSet}
          onClose={() => setShowModalSetPopover(false)}
        />
      )}
    </div>
  );
}

export default WallhavenPage;

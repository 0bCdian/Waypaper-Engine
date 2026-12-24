import { useEffect, useState } from "react";
import { useHistoryStore } from "../stores/historyStore";
import { useContextMenuStore } from "../stores/contextMenuStore";
import { useShallow } from "zustand/react/shallow";
import { useMonitorStore } from "../stores/monitors";
import { buildHistoryEntryMenuItems } from "../utils/historyContextMenuItems";
import { confirmDialog } from "../components/ConfirmDialog";
import type { ImageHistoryEntry, Image, MonitorMode } from "../../electron/daemon-go-types";
import { notifyWallpaperApplyFailed } from "../utils/daemonUserFacingError";
import { getThumbnailSrc } from "../utils/utilities";
import { formatHistoryTime, groupHistoryByDay } from "../utils/historyGroups";
import { cn } from "../utils/cn";
import { daemonClient } from "@/client";
import { useToastStore } from "../stores/toastStore";

function sourceLabel(entry: ImageHistoryEntry): string {
  switch (entry.source.type) {
    case "playlist":
      return entry.source.playlist_name ? `Playlist: ${entry.source.playlist_name}` : "Playlist";
    case "random":
      return "Random";
    case "history":
      return "History replay";
    case "restore":
      return "Restored";
    default:
      return "Manual";
  }
}

const SHARED_MODE_LABELS: Partial<Record<MonitorMode, string>> = {
  clone: "Clone",
  extend: "Extend",
};

function EntryThumbnail({ image, applying }: { image: Image | undefined; applying: boolean }) {
  return (
    <div className="neo-history-thumb relative flex h-12 w-20 shrink-0 items-center justify-center overflow-hidden rounded-[var(--wp-radius-sm)] bg-base-300 outline -outline-offset-1 outline-base-content/10">
      {image ? (
        <img
          src={getThumbnailSrc(image)}
          alt={image.name}
          className={cn("size-full object-cover", applying && "brightness-50")}
          loading="lazy"
          draggable={false}
        />
      ) : (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-faint"
          aria-hidden
        >
          <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
          <circle cx="9" cy="9" r="2" />
          <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
        </svg>
      )}
      {applying && <span className="loading loading-spinner loading-sm absolute text-white" />}
    </div>
  );
}

function HistoryEntry({
  entry,
  image,
  now,
  onContextMenu,
}: {
  entry: ImageHistoryEntry;
  image: Image | undefined;
  now: Date;
  onContextMenu: (e: React.MouseEvent, entry: ImageHistoryEntry) => void;
}) {
  const [applying, setApplying] = useState(false);
  const restoreWallpaper = () => {
    if (applying) return;
    setApplying(true);
    void daemonClient
      .setWallpaper(entry.image_id, undefined, entry.mode, entry.monitors)
      .then(() => useToastStore.getState().addToast("Wallpaper applied", "success", 2000))
      .catch(notifyWallpaperApplyFailed)
      .finally(() => setApplying(false));
  };

  const isDeleted = !image;
  const sharedModeLabel = SHARED_MODE_LABELS[entry.mode];

  return (
    <button
      type="button"
      onClick={restoreWallpaper}
      disabled={applying || isDeleted}
      aria-busy={applying}
      onContextMenu={(e) => onContextMenu(e, entry)}
      className={cn(
        "neo-history-row flex w-full items-center gap-4 rounded-[var(--wp-radius-md)] px-3 py-2.5 text-left transition-colors",
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
        !isDeleted && "cursor-pointer hover:bg-base-200 disabled:cursor-wait",
      )}
    >
      <EntryThumbnail image={image} applying={applying} />
      <div className={cn("min-w-0 flex-1", isDeleted && "opacity-70")}>
        <p className="truncate font-medium text-base-content">{entry.image_name}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          {isDeleted && <span className="badge badge-xs badge-ghost">Deleted</span>}
          {sharedModeLabel && <span className="badge badge-xs badge-ghost">{sharedModeLabel}</span>}
          <span className="badge badge-xs badge-ghost">{sourceLabel(entry)}</span>
          {entry.monitors.map((m) => (
            <span key={m} className="badge badge-xs badge-outline">
              {m}
            </span>
          ))}
        </div>
      </div>
      <span className="shrink-0 text-xs text-muted tabular-nums">
        {formatHistoryTime(entry.set_at, now)}
      </span>
    </button>
  );
}

function entryCountLabel(count: number, hasMore: boolean): string {
  if (hasMore) return `${count}+ entries`;
  return count === 1 ? "1 entry" : `${count} entries`;
}

const History = () => {
  const {
    entries,
    imageCache,
    isLoading,
    hasMore,
    loadFailed,
    fetchHistory,
    loadMore,
    clearHistory,
  } = useHistoryStore(
    useShallow((s) => ({
      entries: s.entries,
      imageCache: s.imageCache,
      isLoading: s.isLoading,
      hasMore: s.hasMore,
      loadFailed: s.loadFailed,
      fetchHistory: s.fetchHistory,
      loadMore: s.loadMore,
      clearHistory: s.clearHistory,
    })),
  );
  const monitors = useMonitorStore((s) => s.monitorsList);
  const openContextMenu = useContextMenuStore((s) => s.open);

  useEffect(() => {
    fetchHistory();

    const disposers = [
      daemonClient.on("gallery_changed", (data: unknown) => {
        const payload = data as { domain?: string };
        if (payload?.domain === "history") useHistoryStore.getState().reset();
      }),
      daemonClient.on("wallpaper_changed", () => {
        useHistoryStore.getState().fetchHistory();
      }),
    ];

    return () => {
      for (const dispose of disposers) dispose();
    };
  }, [fetchHistory]);

  const handleContextMenu = (e: React.MouseEvent, entry: ImageHistoryEntry) => {
    const items = buildHistoryEntryMenuItems(entry, monitors);
    openContextMenu(e, items);
  };

  const handleClear = async () => {
    const confirmed = await confirmDialog({
      title: "Clear wallpaper history",
      message: "Are you sure you want to delete all wallpaper history? This cannot be undone.",
      confirmLabel: "Clear all",
      danger: true,
    });
    if (confirmed) void clearHistory();
  };

  const now = new Date();

  return (
    <div className="flex flex-col h-full p-4 gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-base-content">Wallpaper History</h2>
          {entries.length > 0 && (
            <p className="text-sm text-muted">{entryCountLabel(entries.length, hasMore)}</p>
          )}
        </div>
        {entries.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            className="btn btn-outline btn-error btn-sm not-hover:border-[var(--wp-border-color)]"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <title>Clear</title>
              <path d="M3 6h18" />
              <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
              <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
              <line x1="10" x2="10" y1="11" y2="17" />
              <line x1="14" x2="14" y1="11" y2="17" />
            </svg>
            Clear all
          </button>
        )}
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto">
        {isLoading && entries.length === 0 ? (
          <div className="flex items-center justify-center h-32">
            <span className="loading loading-spinner loading-md" />
          </div>
        ) : entries.length === 0 && loadFailed ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3 text-muted">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="48"
              height="48"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              aria-hidden
            >
              <circle cx="12" cy="12" r="10" />
              <path d="M12 7v6M12 16.5v.01" />
            </svg>
            <p className="text-sm">Couldn't load history</p>
            <button type="button" onClick={() => void fetchHistory()} className="btn btn-sm">
              Retry
            </button>
          </div>
        ) : entries.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3 text-muted">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="48"
              height="48"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
            <p className="text-sm">No history yet</p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {groupHistoryByDay(entries, now).map((group) => (
              <section key={group.label}>
                <h3 className="neo-history-heading sticky top-0 z-10 bg-base-100 px-3 py-1.5 font-[family-name:var(--font-display)] text-xs font-semibold text-muted">
                  {group.label}
                </h3>
                <ul>
                  {group.entries.map((entry) => (
                    <li key={entry.id}>
                      <HistoryEntry
                        entry={entry}
                        image={imageCache.get(entry.image_id)}
                        now={now}
                        onContextMenu={handleContextMenu}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {hasMore && (
              <div className="py-4 flex justify-center">
                <button
                  type="button"
                  onClick={() => void loadMore()}
                  disabled={isLoading}
                  className="btn btn-ghost btn-sm"
                >
                  {isLoading ? (
                    <span className="loading loading-spinner loading-sm" />
                  ) : (
                    "Load more"
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default History;

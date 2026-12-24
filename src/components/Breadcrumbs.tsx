import { useEffect, useMemo, type ReactNode } from "react";
import { useDroppable } from "@dnd-kit/react";
import type { Folder } from "../../electron/daemon-go-types";
import { useFoldersStore } from "../stores/foldersStore";
import { useImagesStore } from "../stores/images";
import { useContextMenuStore } from "../stores/contextMenuStore";
import { useImageDetailStore } from "../stores/imageDetailStore";
import { useToastStore } from "../stores/toastStore";
import { useDragStore, type DropTargetData } from "../stores/dragStore";
import { useInlineRename } from "../hooks/useInlineRename";
import { openFolder, stepBack, stepForward } from "../utils/folderNavigation";
import { isKeyboardTargetInsideEditableField } from "../utils/keyboardTarget";
import { cn } from "../utils/cn";
import { MonitorButton } from "./MonitorButton";
import { FolderIcon } from "./FolderCard";

const HOME_ICON = (
  <svg viewBox="0 0 20 20" fill="currentColor" className="size-4 shrink-0" aria-hidden>
    <path
      fillRule="evenodd"
      d="M9.293 2.293a1 1 0 011.414 0l7 7A1 1 0 0117 11h-1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-3a1 1 0 00-1-1H9a1 1 0 00-1 1v3a1 1 0 01-1 1H5a1 1 0 01-1-1v-6H3a1 1 0 01-.707-1.707l7-7z"
      clipRule="evenodd"
    />
  </svg>
);

function Chevron({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden>
      <path
        fillRule="evenodd"
        d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
        clipRule="evenodd"
      />
    </svg>
  );
}

const SEPARATOR = <Chevron className="size-3 shrink-0 text-faint" />;

function DroppableBreadcrumb({
  folderId,
  children,
}: {
  folderId: number | null;
  children: ReactNode;
}) {
  const dropData = useMemo<DropTargetData>(() => ({ type: "breadcrumb", folderId }), [folderId]);
  const { ref, isDropTarget } = useDroppable({
    id: `breadcrumb-${folderId ?? "root"}`,
    data: dropData,
  });

  return (
    <span
      ref={ref}
      className={cn(
        "flex rounded transition-colors duration-150",
        folderId !== null && "min-w-0",
        isDropTarget && "bg-primary/20",
      )}
    >
      {children}
    </span>
  );
}

function HistoryButtons() {
  const canGoBack = useFoldersStore((s) => s.backSpots.length > 0);
  const canGoForward = useFoldersStore((s) => s.forwardSpots.length > 0);

  useEffect(() => {
    const isBlocked = () =>
      useImageDetailStore.getState().isOpen ||
      document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]') !== null;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isKeyboardTargetInsideEditableField(e.target) || isBlocked()) return;
      const isPlain = !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;
      if ((e.altKey && e.key === "ArrowLeft") || (isPlain && e.key === "Backspace")) {
        e.preventDefault();
        stepBack();
      } else if (e.altKey && e.key === "ArrowRight") {
        e.preventDefault();
        stepForward();
      }
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return;
      e.preventDefault();
      if (isBlocked()) return;
      if (e.button === 3) stepBack();
      else stepForward();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);

  return (
    <div className="flex shrink-0">
      <button
        type="button"
        aria-label="Back"
        disabled={!canGoBack}
        onClick={stepBack}
        className="btn btn-ghost btn-sm btn-square disabled:bg-transparent"
      >
        <Chevron className="size-5 rotate-180" />
      </button>
      <button
        type="button"
        aria-label="Forward"
        disabled={!canGoForward}
        onClick={stepForward}
        className="btn btn-ghost btn-sm btn-square disabled:bg-transparent"
      >
        <Chevron className="size-5" />
      </button>
    </div>
  );
}

function FolderTitle({ folder }: { folder: Folder }) {
  const imageCount = useImagesStore((s) => (s.isQueried ? (s.pagination?.total_items ?? 0) : 0));
  const rename = useInlineRename({
    currentName: folder.name,
    onSubmit: async (name) => {
      try {
        await useFoldersStore.getState().renameFolder(folder.id, name);
      } catch {
        useToastStore.getState().addToast("Failed to rename folder", "error");
      }
    },
  });

  return (
    <h2 className="flex min-w-0 items-center gap-2 text-xl font-bold text-base-content">
      <FolderIcon className="size-6 shrink-0 text-primary @max-xs:hidden" />
      {rename.isRenaming ? (
        <input
          ref={rename.renameInputRef}
          type="text"
          aria-label="Folder name"
          className="input input-sm min-w-0 text-lg font-bold"
          value={rename.renameName}
          onChange={(e) => rename.setRenameName(e.target.value)}
          onBlur={() => void rename.submitRename()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") rename.renameInputRef.current?.blur();
            else if (e.key === "Escape") rename.cancelRename();
          }}
        />
      ) : (
        <button
          type="button"
          title={folder.name}
          onClick={rename.startRename}
          className="min-w-0 cursor-text truncate rounded-[var(--wp-radius-sm)] px-1 text-left hover:bg-base-content/10"
        >
          {folder.name}
        </button>
      )}
      {imageCount > 0 && (
        <span
          aria-label={`${imageCount} images`}
          className="shrink-0 text-sm font-medium tabular-nums text-faint @max-xs:hidden"
        >
          {imageCount}
        </span>
      )}
    </h2>
  );
}

function Breadcrumbs() {
  const breadcrumbPath = useFoldersStore((s) => s.breadcrumbPath);
  const isAtRoot = useFoldersStore((s) => s.currentFolderId === null);
  const isMovingItems = useDragStore((s) => s.isDragging && s.dragType !== "playlist-item");
  const openContextMenu = useContextMenuStore((s) => s.open);

  const current = breadcrumbPath.at(-1);
  const ancestors = breadcrumbPath.slice(0, -1);
  const showFullPath = !isAtRoot && isMovingItems;
  const visibleAncestors = showFullPath ? ancestors : ancestors.slice(-1);
  const hiddenAncestors = ancestors.slice(0, ancestors.length - visibleAncestors.length);

  return (
    <nav
      className={cn(
        "grid min-h-13 items-center px-3 py-1.5 text-sm",
        !showFullPath && "grid-cols-[minmax(min(30rem,100%-4rem),1fr)_auto_minmax(0,1fr)]",
      )}
      aria-label="Breadcrumb"
    >
      <div className="flex min-w-0 items-center gap-1 pr-3">
        <HistoryButtons />
        <DroppableBreadcrumb folderId={null}>
          <button
            type="button"
            aria-label="Gallery"
            aria-current={isAtRoot ? "page" : undefined}
            onClick={() => openFolder(null)}
            className={cn(
              "btn btn-ghost btn-sm gap-1.5 px-2",
              isAtRoot ? "pointer-events-none font-semibold" : "text-muted",
            )}
          >
            {HOME_ICON}
            {isAtRoot && "Gallery"}
          </button>
        </DroppableBreadcrumb>

        {hiddenAncestors.length > 0 && (
          <>
            {SEPARATOR}
            <button
              type="button"
              aria-label="More folders"
              onClick={(e) =>
                openContextMenu(
                  e,
                  hiddenAncestors.map((folder) => ({
                    type: "action",
                    label: folder.name,
                    icon: <FolderIcon />,
                    onClick: () => openFolder(folder.id),
                  })),
                )
              }
              className="btn btn-ghost btn-sm shrink-0 px-2 text-muted"
            >
              …
            </button>
          </>
        )}

        {visibleAncestors.map((folder) => (
          <span
            key={folder.id}
            className="flex min-w-14 max-w-48 shrink-[4] items-center gap-1 @max-sm:hidden"
          >
            {SEPARATOR}
            <DroppableBreadcrumb folderId={folder.id}>
              <button
                type="button"
                title={folder.name}
                onClick={() => openFolder(folder.id)}
                className="btn btn-ghost btn-sm block min-w-0 shrink truncate px-2 text-muted"
              >
                {folder.name}
              </button>
            </DroppableBreadcrumb>
          </span>
        ))}

        {!isAtRoot && current && (
          <>
            {SEPARATOR}
            <FolderTitle key={current.id} folder={current} />
          </>
        )}
      </div>

      {!showFullPath && <MonitorButton />}
    </nav>
  );
}

export default Breadcrumbs;

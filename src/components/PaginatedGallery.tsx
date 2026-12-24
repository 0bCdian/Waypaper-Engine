import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useDroppable } from "@dnd-kit/react";
import BottomDock from "./BottomDock";
import EmptyFolder from "./EmptyFolder";
import FolderCard from "./FolderCard";
import { useGalleryControls } from "../hooks/useGalleryControls";
import { useImagePagination } from "../hooks/useImagePagination";
import { galleryHasActiveFilters } from "../utils/galleryFilterTokens";
import { LazyMotion, m, AnimatePresence, domMax } from "framer-motion";
import { useImagesStore } from "../stores/images";
import { useFoldersStore } from "../stores/foldersStore";
import { useContextMenuStore } from "../stores/contextMenuStore";
import { buildGalleryMenuItems } from "../utils/contextMenuItems";
import { cn } from "../utils/cn";
import { useDragStore, type DropTargetData } from "../stores/dragStore";

function GalleryDropZone({
  children,
  onPointerDown,
}: {
  children: React.ReactNode;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
}) {
  const dropData = useMemo<DropTargetData>(() => ({ type: "gallery" }), []);
  const isDragging = useDragStore((s) => s.isDragging);
  const { ref } = useDroppable({
    id: "gallery-area",
    data: dropData,
    collisionPriority: -1,
  });

  return (
    <div
      ref={ref}
      onPointerDown={onPointerDown}
      data-gallery-scroll=""
      className={cn(
        "flex-1 min-h-0 overflow-x-hidden scrollbar-thin scrollbar-track-transparent scrollbar-thumb-base-300 scrollbar-thumb-rounded-sm p-[length:var(--wp-gallery-scroll-padding)]",
        isDragging ? "overflow-y-hidden" : "overflow-y-auto",
      )}
      style={{ scrollbarGutter: "stable" }}
    >
      {children}
    </div>
  );
}

function RestoreScroll({
  folderId,
  page,
  itemCount,
}: {
  folderId: number | null;
  page: number;
  itemCount: number;
}) {
  const isSettled = useRef(false);
  useLayoutEffect(() => {
    const scroller = document.querySelector("[data-gallery-scroll]");
    if (!scroller || isSettled.current) return;
    const spot = useFoldersStore.getState().restoreSpot;
    const target = spot?.folderId === folderId && spot.page === page ? spot.scrollTop : 0;
    scroller.scrollTop = target;
    isSettled.current = scroller.scrollTop >= Math.floor(target);
  }, [folderId, page, itemCount]);
  return null;
}

type PaginatedGalleryProps = {
  onMarqueePointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  gridRef: RefObject<HTMLDivElement | null>;
  marqueeRef: RefObject<HTMLDivElement | null>;
};

function PaginatedGallery({ onMarqueePointerDown, gridRef, marqueeRef }: PaginatedGalleryProps) {
  const { imagesToShow, handlePageChange, currentPage, totalPages } = useImagePagination();
  useGalleryControls(gridRef);
  const folders = useFoldersStore((s) => s.folders);
  const currentFolderId = useFoldersStore((s) => s.currentFolderId);
  const createdFolderId = useFoldersStore((s) => s.createdFolderId);
  const filters = useImagesStore((s) => s.filters);
  const hasNoImages = useImagesStore((s) => s.isQueried && s.isEmpty);
  const isLoadingFolders = useFoldersStore((s) => s.isLoading);
  const isEmptyFolder =
    hasNoImages &&
    !isLoadingFolders &&
    currentFolderId !== null &&
    folders.length === 0 &&
    !galleryHasActiveFilters(filters);
  const ref = useRef<HTMLDivElement>(null);
  const openContextMenu = useContextMenuStore((s) => s.open);

  const handleContextMenu = (e: React.MouseEvent) => {
    openContextMenu(e, buildGalleryMenuItems());
  };

  const hasActiveFilters = galleryHasActiveFilters(filters);

  const visibleFolders =
    currentPage === 1
      ? folders.filter((folder) => !hasActiveFilters || folder.id === createdFolderId)
      : [];

  return (
    <LazyMotion features={domMax}>
      <AnimatePresence>
        <m.div
          ref={ref}
          onHoverStart={() => {
            if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
          }}
          tabIndex={-1}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.5 }}
          className="flex-1 min-h-0 flex flex-col transition focus:outline-hidden"
          onContextMenu={handleContextMenu}
        >
          <GalleryDropZone onPointerDown={onMarqueePointerDown}>
            <AnimatePresence mode="wait">
              <m.div
                ref={gridRef}
                key={`${currentFolderId ?? "root"}-${currentPage}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="m-auto w-full grid grid-cols-[repeat(auto-fit,minmax(min(var(--wp-gallery-min-col),100%),1fr))] gap-3 xl:gap-4 2xl:gap-5 [@media(max-height:1080px)]:gap-2 [@media(max-height:1080px)]:xl:gap-3 [@media(max-height:1080px)]:2xl:gap-4 [&>:only-child]:max-w-[400px] [&>:only-child]:justify-self-center [@media(max-height:1080px)]:[&>:only-child]:max-w-[320px]"
              >
                <RestoreScroll
                  folderId={currentFolderId}
                  page={currentPage}
                  itemCount={imagesToShow.length + visibleFolders.length}
                />
                {isEmptyFolder && <EmptyFolder />}
                {visibleFolders.map((folder) => (
                  <FolderCard key={`folder-${folder.id}`} folder={folder} />
                ))}
                {imagesToShow}
              </m.div>
            </AnimatePresence>
          </GalleryDropZone>

          <div
            ref={marqueeRef}
            hidden
            aria-hidden
            className="pointer-events-none fixed z-[200] border-2 border-primary/90 bg-primary/15"
          />

          <BottomDock
            currentPage={currentPage}
            totalPages={totalPages}
            handlePageChange={handlePageChange}
          />
        </m.div>
      </AnimatePresence>
    </LazyMotion>
  );
}

export default PaginatedGallery;

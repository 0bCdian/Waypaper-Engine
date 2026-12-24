import { useEffect, type RefObject } from "react";
import { useContextMenuStore } from "../stores/contextMenuStore";
import { useDragStore } from "../stores/dragStore";
import { useFoldersStore } from "../stores/foldersStore";
import { useGalleryZoomStore } from "../stores/galleryZoomStore";
import { useImageDetailStore } from "../stores/imageDetailStore";
import { useImagesStore } from "../stores/images";
import { columnsAfterZoom, nextCardIndex } from "../utils/galleryGrid";
import { deleteSelection } from "../utils/contextMenuItems";
import { copyImages } from "../utils/wallpaperFiles";
import { usePlaylistStore } from "../stores/playlist";
import { clearGallerySelection, selectedStripIds } from "../utils/folderNavigation";
import { isKeyboardTargetInsideEditableField } from "../utils/keyboardTarget";

const CARD_SELECTOR = "[data-gallery-image-root], [data-folder-card]";
const MIN_CARD_WIDTH_PX = 112;
const WHEEL_STEP = 50;

function zoomTo(grid: HTMLElement, zoom: number, anchor: Element | null | undefined) {
  const topBefore = anchor?.getBoundingClientRect().top;
  useGalleryZoomStore.getState().setZoom(zoom);
  if (anchor && topBefore !== undefined && grid.parentElement) {
    grid.parentElement.scrollTop += anchor.getBoundingClientRect().top - topBefore;
  }
}

const columnCount = (grid: HTMLElement) =>
  getComputedStyle(grid).gridTemplateColumns.split(" ").length;

function stepZoom(grid: HTMLElement, direction: 1 | -1, anchor: Element | null | undefined) {
  const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
  const width = grid.clientWidth;
  const columns = columnCount(grid);
  const next = columnsAfterZoom(
    { width, gap, columns, minCardWidth: MIN_CARD_WIDTH_PX },
    direction,
  );
  if (next === columns) return;
  const minCol = parseFloat(getComputedStyle(grid).getPropertyValue("--wp-gallery-min-col"));
  const cardWidth = Math.floor((width - (next - 1) * gap) / next);
  zoomTo(grid, (useGalleryZoomStore.getState().zoom * cardWidth) / minCol, anchor);
}

function firstVisibleCard(grid: HTMLElement) {
  const top = grid.parentElement?.getBoundingClientRect().top ?? 0;
  return [...grid.querySelectorAll<HTMLElement>(CARD_SELECTOR)].find(
    (card) => card.getBoundingClientRect().top >= top,
  );
}

function selectCard(card: HTMLElement, isExtending: boolean) {
  if (!isExtending) clearGallerySelection();
  if (card.dataset.folderId) {
    const folderId = Number(card.dataset.folderId);
    useFoldersStore.setState(({ selectedFolderIds }) => ({
      selectedFolderIds: new Set(selectedFolderIds).add(folderId),
    }));
  } else {
    const images = useImagesStore.getState();
    images.setSelectedImages(new Set(images.selectedImages).add(Number(card.dataset.imageId)));
  }
}

function moveToCard(grid: HTMLElement, e: KeyboardEvent) {
  const cards = [...grid.querySelectorAll<HTMLElement>(CARD_SELECTOR)];
  if (cards.length === 0) return;
  const current = cards.findIndex((card) => card.contains(document.activeElement));
  const target =
    current === -1
      ? firstVisibleCard(grid)
      : cards[nextCardIndex(e.key, current, cards.length, columnCount(grid))];
  if (!target) return;
  if (e.shiftKey && current !== -1) selectCard(cards[current]!, true);
  selectCard(target, e.shiftKey);
  const focusable = target.dataset.folderId
    ? target
    : target.querySelector<HTMLElement>('[role="button"]');
  focusable?.focus({ preventScroll: true });
  target.scrollIntoView({ block: "nearest" });
}

const isTyping = (target: EventTarget | null) =>
  isKeyboardTargetInsideEditableField(target) &&
  !(target instanceof HTMLInputElement && target.type === "checkbox");

const isBlocked = () =>
  useContextMenuStore.getState().isOpen ||
  useDragStore.getState().isDragging ||
  useImageDetailStore.getState().isOpen ||
  document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]') !== null;

const clearStripSelection = () => {
  if (usePlaylistStore.getState().selectedIds.size > 0) {
    usePlaylistStore.setState({ selectedIds: new Set() });
  }
};

export function useGalleryControls(gridRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const stopImages = useImagesStore.subscribe(({ selectedImages }, before) => {
      if (selectedImages !== before.selectedImages && selectedImages.size > 0) {
        clearStripSelection();
      }
    });
    const stopFolders = useFoldersStore.subscribe(({ selectedFolderIds }, before) => {
      if (selectedFolderIds !== before.selectedFolderIds && selectedFolderIds.size > 0) {
        clearStripSelection();
      }
    });
    return () => {
      stopImages();
      stopFolders();
    };
  }, []);

  useEffect(() => {
    let wheelDistance = 0;

    const onWheel = (e: WheelEvent) => {
      const grid = gridRef.current;
      if (!e.ctrlKey || !grid?.parentElement?.contains(e.target as Node)) return;
      e.preventDefault();
      wheelDistance += e.deltaY;
      if (Math.abs(wheelDistance) < WHEEL_STEP) return;
      const direction = wheelDistance < 0 ? 1 : -1;
      wheelDistance = 0;
      stepZoom(grid, direction, (e.target as Element).closest(CARD_SELECTOR));
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const grid = gridRef.current;
      if (!grid || e.defaultPrevented || e.altKey || isBlocked()) return;
      const stripIds = selectedStripIds();
      if ((e.ctrlKey || e.metaKey) && e.key === "c") {
        const ids = stripIds.length > 0 ? stripIds : [...useImagesStore.getState().selectedImages];
        if (ids.length === 0 || isTyping(e.target) || getSelection()?.toString()) return;
        e.preventDefault();
        void copyImages(ids);
      } else if (e.ctrlKey || e.metaKey) {
        if (!["+", "=", "-", "0"].includes(e.key)) return;
        e.preventDefault();
        const anchor =
          document.activeElement?.closest(CARD_SELECTOR) ?? firstVisibleCard(grid) ?? null;
        if (e.key === "0") zoomTo(grid, 1, anchor);
        else stepZoom(grid, e.key === "-" ? -1 : 1, anchor);
      } else if (e.key === "Delete" && !isTyping(e.target)) {
        if (stripIds.length > 0) {
          usePlaylistStore.getState().removeImagesFromPlaylist(new Set(stripIds));
        } else {
          void deleteSelection();
        }
      } else if (e.key.startsWith("Arrow") && !isTyping(e.target)) {
        e.preventDefault();
        moveToCard(grid, e);
      }
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [gridRef]);
}

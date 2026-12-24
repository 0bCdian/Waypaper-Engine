import { useEffect, type RefObject } from "react";
import { useContextMenuStore } from "../stores/contextMenuStore";
import { useDragStore } from "../stores/dragStore";
import { useGalleryZoomStore } from "../stores/galleryZoomStore";
import { useImageDetailStore } from "../stores/imageDetailStore";
import { columnsAfterZoom } from "../utils/galleryGrid";

export const CARD_SELECTOR = "[data-gallery-image-root], [data-folder-card], [data-wallhaven-card]";
const MIN_CARD_WIDTH_PX = 112;
const WHEEL_STEP = 50;

function zoomTo(grid: HTMLElement, zoom: number, anchor: Element | null | undefined) {
  const topBefore = anchor?.getBoundingClientRect().top;
  useGalleryZoomStore.getState().setZoom(zoom);
  if (anchor && topBefore !== undefined && grid.parentElement) {
    grid.parentElement.scrollTop += anchor.getBoundingClientRect().top - topBefore;
  }
}

export const columnCount = (grid: HTMLElement) =>
  getComputedStyle(grid).gridTemplateColumns.split(" ").length;

function stepZoom(grid: HTMLElement, direction: 1 | -1, anchor: Element | null | undefined) {
  const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
  const { width } = grid.getBoundingClientRect();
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

export function firstVisibleCard(grid: HTMLElement) {
  const top = grid.parentElement?.getBoundingClientRect().top ?? 0;
  return [...grid.querySelectorAll<HTMLElement>(CARD_SELECTOR)].find(
    (card) => card.getBoundingClientRect().top >= top,
  );
}

export const isGalleryBlocked = () =>
  useContextMenuStore.getState().isOpen ||
  useDragStore.getState().isDragging ||
  useImageDetailStore.getState().isOpen ||
  document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]') !== null;

export function useGalleryZoom(gridRef: RefObject<HTMLElement | null>) {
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
      if (!grid || e.defaultPrevented || e.altKey || isGalleryBlocked()) return;
      if (!(e.ctrlKey || e.metaKey) || !["+", "=", "-", "0"].includes(e.key)) return;
      e.preventDefault();
      const anchor =
        document.activeElement?.closest(CARD_SELECTOR) ?? firstVisibleCard(grid) ?? null;
      if (e.key === "0") zoomTo(grid, 1, anchor);
      else stepZoom(grid, e.key === "-" ? -1 : 1, anchor);
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [gridRef]);
}

import { useEffect } from "react";
import { useDragDropManager } from "@dnd-kit/react";
import { useDragStore } from "../stores/dragStore";
import { drawDragIcon } from "../utils/dragStack";
import { logger } from "../utils/logger";
import { filePaths, loadDraggedImages } from "../utils/wallpaperFiles";

const LEAVE_DISTANCE = 64;

const hasLeftWindow = (e: PointerEvent) =>
  e.clientX < -LEAVE_DISTANCE ||
  e.clientY < -LEAVE_DISTANCE ||
  e.clientX > window.innerWidth + LEAVE_DISTANCE ||
  e.clientY > window.innerHeight + LEAVE_DISTANCE;

export function useDragOut() {
  const manager = useDragDropManager();
  const isDragging = useDragStore((s) => s.isDragging);

  useEffect(() => {
    const items = useDragStore.getState().stack?.items;
    if (!isDragging || !manager || !items) return;
    const prepared = loadDraggedImages(items).then(async (images) => ({
      paths: filePaths(images),
      icon: await drawDragIcon(images),
      scaleFactor: devicePixelRatio,
    }));
    prepared.catch((err) => logger.error("Preparing drag out failed:", err));

    const handOver = async () => {
      stopWatching();
      useDragStore.setState({ stack: null, isDraggingOut: true });
      void manager.actions.stop({ canceled: true });
      try {
        await window.API_RENDERER.startFileDrag(await prepared);
      } catch (err) {
        logger.error("Drag out failed:", err);
      } finally {
        useDragStore.setState({ isDraggingOut: false });
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (hasLeftWindow(e)) void handOver();
    };
    const onBlur = () => void handOver();
    const stopWatching = () => {
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("blur", onBlur);
    };
    window.addEventListener("pointermove", onPointerMove, true);
    window.addEventListener("blur", onBlur);
    return stopWatching;
  }, [isDragging, manager]);
}

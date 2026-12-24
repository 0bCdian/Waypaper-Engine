import type { ReactNode } from "react";
import type { Draggable, DragOperation, Droppable } from "@dnd-kit/abstract";
import { DragDropProvider, DragOverlay } from "@dnd-kit/react";
import { AutoScroller, PointerSensor, PointerActivationConstraints } from "@dnd-kit/dom";
import {
  useDragStore,
  type DragItem,
  type DragLanding,
  type DragSourceData,
  type DropTargetData,
} from "../../stores/dragStore";
import { useFoldersStore, getAllImageIdsInFolder } from "../../stores/foldersStore";
import { useImagesStore } from "../../stores/images";
import { usePlaylistStore } from "../../stores/playlist";
import DragStack from "./DragStack";
import { useDragOut } from "../../hooks/useDragOut";
import { isInView, STACK_MAX_CARDS } from "../../utils/dragStack";
import { logger } from "../../utils/logger";
import { moveItems, selectedStripIds } from "../../utils/folderNavigation";
import { movePlaylistImages } from "../../utils/playlistStripReorder";
import { playlistGalleryDragAddsImages } from "../../utils/playlistGalleryDrag";

const SIDEWAYS_AUTO_SCROLL = AutoScroller.configure({ threshold: { x: 0.2, y: 0 } });

const POINTER_SENSOR = PointerSensor.configure({
  activationConstraints: [new PointerActivationConstraints.Distance({ value: 8 })],
});

function getDraggedItems(data: DragSourceData): { imageIds: number[]; folderIds: number[] } {
  if (data.type === "playlist-item") {
    const selected = selectedStripIds();
    const isSelected = data.imageId != null && selected.includes(data.imageId);
    return { imageIds: isSelected ? selected : [data.imageId!], folderIds: [] };
  }
  const { selectedImages } = useImagesStore.getState();
  const { selectedFolderIds } = useFoldersStore.getState();
  const isSelected =
    (data.imageId != null && selectedImages.has(data.imageId)) ||
    (data.folderId != null && selectedFolderIds.has(data.folderId));
  if (isSelected) {
    return { imageIds: Array.from(selectedImages), folderIds: Array.from(selectedFolderIds) };
  }
  return data.type === "folder"
    ? { imageIds: [], folderIds: [data.folderId!] }
    : { imageIds: [data.imageId!], folderIds: [] };
}

const stripSelector = (item: DragItem) => `[data-playlist-image-id="${item.id}"]`;

const homeSelector = (type: DragSourceData["type"]) => (item: DragItem) => {
  if (item.kind === "folder") return `[data-folder-card][data-folder-id="${item.id}"]`;
  return type === "playlist-item"
    ? stripSelector(item)
    : `[data-gallery-image-root][data-image-id="${item.id}"]`;
};

type Operation = DragOperation<Draggable, Droppable>;

const GONE: DragLanding = { find: () => "", isAbsorbed: true };

function stackItems(data: DragSourceData): DragItem[] {
  const { imageIds, folderIds } = getDraggedItems(data);
  const items: DragItem[] = [
    ...imageIds.map((id) => ({ kind: "image" as const, id })),
    ...folderIds.map((id) => ({ kind: "folder" as const, id })),
  ];
  const findHome = homeSelector(data.type);
  return items.map((item, index) => {
    if (index >= STACK_MAX_CARDS) return item;
    const home = document.querySelector(findHome(item));
    if (!home) return item;
    const picture = home.querySelector("img");
    if (!isInView(home)) return { ...item, picture };
    const { x, y, width, height } = home.getBoundingClientRect();
    return { ...item, picture, origin: { x: x + width / 2, y: y + height / 2, width } };
  });
}

function getLanding(source: DragSourceData, target: DropTargetData | undefined): DragLanding {
  if (source.type === "playlist-item" && (!target || target.type === "gallery")) return GONE;
  if (target?.type === "playlist") {
    if (source.type === "playlist-item") return { find: stripSelector };
    const alreadyAdded = usePlaylistStore.getState().playlistImagesSet;
    const findHome = homeSelector(source.type);
    return {
      find: (item) => {
        if (item.kind === "folder") return "";
        return alreadyAdded.has(item.id) ? findHome(item) : stripSelector(item);
      },
    };
  }
  if (source.type !== "playlist-item" && target?.type === "folder") {
    return {
      find: () => `[data-folder-card][data-folder-id="${target.folderId}"]`,
      isAbsorbed: true,
    };
  }
  if (source.type !== "playlist-item" && target?.type === "breadcrumb") return GONE;
  return { find: homeSelector(source.type) };
}

function findInsertAt({ source, target, position }: Operation): number | null {
  const data = source?.data as DragSourceData | undefined;
  if (!data || (target?.data as DropTargetData | undefined)?.type !== "playlist") return null;
  const { dragType, dragIds } = useDragStore.getState();
  const isReordering = data.type === "playlist-item";
  if (!isReordering && !playlistGalleryDragAddsImages(dragType, dragIds)) return null;
  const strip = document.querySelector<HTMLElement>("[data-playlist-strip]");
  if (!strip) return null;
  const x = position.current.x - strip.getBoundingClientRect().left + strip.scrollLeft;
  const lifted = new Set(isReordering ? dragIds.map(String) : []);
  return [...strip.querySelectorAll<HTMLElement>("[data-strip-slot]")].filter(
    (slot) => !lifted.has(slot.dataset.stripSlot!) && slot.offsetLeft + slot.offsetWidth / 2 < x,
  ).length;
}

const trackInsertion = ({ operation }: { operation: Operation }) =>
  useDragStore.getState().setInsertAt(findInsertAt(operation));

function DragOut() {
  useDragOut();
  return null;
}

export default function AppDragDropProvider({ children }: { children: ReactNode }) {
  return (
    <DragDropProvider
      sensors={[POINTER_SENSOR]}
      plugins={(defaults) => [...defaults, SIDEWAYS_AUTO_SCROLL]}
      onDragStart={({ operation }) => {
        const data = operation.source?.data as DragSourceData | undefined;
        if (!data) return;
        const { imageIds, folderIds } = getDraggedItems(data);
        useDragStore
          .getState()
          .setDragStart(
            data.type,
            data.type === "folder" ? folderIds : imageIds,
            stackItems(data),
            operation.position.current,
          );
        trackInsertion({ operation });
      }}
      onDragMove={trackInsertion}
      onDragOver={trackInsertion}
      onDragEnd={({ operation, canceled }) => {
        const { finish } = useDragStore.getState();
        const source = operation.source?.data as DragSourceData | undefined;
        const target = operation.target?.data as DropTargetData | undefined;
        if (!source) {
          finish(GONE);
          return;
        }
        if (canceled) {
          finish({ find: homeSelector(source.type) });
          return;
        }
        const landing = getLanding(source, target);
        dispatchDrop(source, target).catch((err) => {
          logger.error("Drop handler error:", err);
        });
        finish(landing);
      }}
    >
      {children}
      <DragOverlay dropAnimation={null}>{null}</DragOverlay>
      <DragStack />
      <DragOut />
    </DragDropProvider>
  );
}

async function dispatchDrop(sourceData: DragSourceData, targetData: DropTargetData | undefined) {
  const insertAt = useDragStore.getState().insertAt ?? undefined;
  const { imageIds, folderIds } = getDraggedItems(sourceData);

  if (sourceData.type === "playlist-item") {
    const movedIds = new Set(imageIds);
    const { playlist, removeImagesFromPlaylist, movePlaylistArrayOrder } =
      usePlaylistStore.getState();
    if (!targetData || targetData.type === "gallery") {
      removeImagesFromPlaylist(movedIds);
    } else if (insertAt !== undefined) {
      const { images, configuration } = playlist;
      const next = movePlaylistImages(
        images,
        movedIds,
        insertAt,
        configuration.type === "time_of_day",
      );
      if (next.some((img, i) => img.image_id !== images[i]?.image_id)) movePlaylistArrayOrder(next);
    }
    return;
  }

  if (!targetData) return;

  if (targetData.type === "folder" || targetData.type === "breadcrumb") {
    const destination = targetData.folderId ?? null;
    await moveItems(
      imageIds,
      folderIds.filter((id) => id !== destination),
      destination,
    );
    return;
  }

  if (targetData.type === "playlist") {
    const nested =
      folderIds.length > 0 ? await Promise.all(folderIds.map(getAllImageIdsInFolder)) : [];
    const ids = [...imageIds, ...nested.flat()];
    if (ids.length > 0) usePlaylistStore.getState().addImagesToPlaylist(ids, insertAt);
  }
}

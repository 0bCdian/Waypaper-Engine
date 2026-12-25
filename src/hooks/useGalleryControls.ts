import { useEffect, type RefObject } from "react";
import { useFoldersStore } from "../stores/foldersStore";
import { useImagesStore } from "../stores/images";
import { nextCardIndex } from "../utils/galleryGrid";
import {
  CARD_SELECTOR,
  columnCount,
  firstVisibleCard,
  isGalleryBlocked,
  useGalleryZoom,
} from "./useGalleryZoom";
import { deleteSelection } from "../menus/contextMenuItems";
import { copyImages } from "../utils/wallpaperFiles";
import { usePlaylistStore } from "../stores/playlist";
import { clearGallerySelection, selectedStripIds } from "../utils/folderNavigation";
import { isKeyboardTargetInsideEditableField } from "../utils/keyboardTarget";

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

const clearStripSelection = () => {
  if (usePlaylistStore.getState().selectedIds.size > 0) {
    usePlaylistStore.setState({ selectedIds: new Set() });
  }
};

export function useGalleryControls(gridRef: RefObject<HTMLElement | null>) {
  useGalleryZoom(gridRef);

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
    const onKeyDown = (e: KeyboardEvent) => {
      const grid = gridRef.current;
      if (!grid || e.defaultPrevented || e.altKey || isGalleryBlocked()) return;
      const isModified = e.ctrlKey || e.metaKey;
      const stripIds = selectedStripIds();
      if (isModified && e.key === "c") {
        const ids = stripIds.length > 0 ? stripIds : [...useImagesStore.getState().selectedImages];
        if (ids.length === 0 || isTyping(e.target) || getSelection()?.toString()) return;
        e.preventDefault();
        void copyImages(ids);
      } else if (isModified) {
        return;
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

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [gridRef]);
}

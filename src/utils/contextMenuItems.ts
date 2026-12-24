import type { MenuItem } from "../stores/contextMenuStore";
import type { rendererImage } from "../types/rendererTypes";
import type { Monitor, Folder, Image } from "../../electron/daemon-go-types";
import { useImagesStore } from "../stores/images";
import { usePlaylistStore } from "../stores/playlist";
import { useImageDetailStore } from "../stores/imageDetailStore";
import { useFoldersStore, getAllImageIdsInFolder } from "../stores/foldersStore";
import { useFolderPickerStore } from "../stores/folderPickerStore";
import { confirmDialog } from "../components/ConfirmDialog";
import openImagesStore from "../hooks/useOpenImages";
import { notifyWallpaperApplyFailed } from "./daemonUserFacingError";
import { buildWallpaperSubmenu } from "./sharedContextMenuHelpers";
import { useToastStore } from "../stores/toastStore";
import { clearGallerySelection, moveItems, openFolder, selectedStripIds } from "./folderNavigation";
import { canPlayFromImage, playFromImage } from "./applyWallpaper";
import { movePlaylistImages } from "./playlistStripReorder";
import { copyImages, toFilesystemPath } from "./wallpaperFiles";
import { daemonClient } from "@/client";

async function exportWallpapersFromRenderer(images: rendererImage[]) {
  if (images.length === 0) return;
  const addToast = useToastStore.getState().addToast;
  try {
    const res = await window.API_RENDERER.exportWallpapersToFolder(
      images.map((img) => ({
        id: img.id,
        name: img.name,
        path: img.path,
        media_type: img.media_type,
        package_root: img.web_meta?.package_root ?? null,
      })),
    );
    if (res.canceled) return;
    if (res.exported === 0 && res.failed > 0) {
      addToast("Export failed for all items", "error", 4000);
      return;
    }
    const msg =
      res.failed > 0
        ? `Exported ${res.exported} of ${images.length} (${res.failed} failed)`
        : `Exported ${res.exported} wallpaper(s) to ${res.destination}`;
    addToast(msg, res.failed > 0 ? "warning" : "success", 5000);
  } catch (e) {
    addToast(e instanceof Error ? e.message : "Export failed", "error");
  }
}

function getParentFolderId(): number | null | undefined {
  const { currentFolderId, breadcrumbPath } = useFoldersStore.getState();
  if (currentFolderId === null) return undefined;
  return breadcrumbPath.at(-2)?.id ?? null;
}

function getSelection(): { imageIds: number[]; folderIds: number[] } {
  return {
    imageIds: Array.from(useImagesStore.getState().selectedImages),
    folderIds: Array.from(useFoldersStore.getState().selectedFolderIds),
  };
}

async function getSelectedImageIds(): Promise<number[]> {
  const { imageIds, folderIds } = getSelection();
  const nested = await Promise.all(folderIds.map(getAllImageIdsInFolder));
  return [...imageIds, ...nested.flat()];
}

function reportFailure(message: string) {
  return () => useToastStore.getState().addToast(message, "error");
}

async function deleteItems(imageIds: number[], folderIds: number[]) {
  const imageName =
    imageIds.length === 1 && useImagesStore.getState().imagesMap.get(imageIds[0]!)?.name;
  const subject = [
    folderIds.length > 0 &&
      `${folderIds.length} folder${folderIds.length === 1 ? "" : "s"} with everything inside`,
    imageIds.length > 0 &&
      (imageName
        ? `"${imageName}"`
        : `${imageIds.length} image${imageIds.length === 1 ? "" : "s"}`),
  ]
    .filter(Boolean)
    .join(" and ");
  const confirmed = await confirmDialog({
    title:
      folderIds.length > 0 ? "Delete items" : `Delete image${imageIds.length === 1 ? "" : "s"}`,
    message: `Are you sure you want to delete ${subject}? This cannot be undone.`,
    confirmLabel: "Delete",
    danger: true,
  });
  if (!confirmed) return;
  try {
    for (const id of folderIds) {
      await useFoldersStore.getState().deleteFolder(id, "delete_all");
    }
    if (imageIds.length > 0) await daemonClient.deleteImages(imageIds);
    clearGallerySelection();
  } catch {
    reportFailure("Failed to delete items")();
  }
}

export async function deleteSelection() {
  const { imageIds, folderIds } = getSelection();
  if (imageIds.length + folderIds.length > 0) await deleteItems(imageIds, folderIds);
}

function moveToParentItems(imageIds: number[], folderIds: number[]): MenuItem[] {
  const parentId = getParentFolderId();
  if (parentId === undefined) return [];
  return [
    {
      type: "action",
      label: "Move to parent folder",
      onClick: () =>
        void moveItems(imageIds, folderIds, parentId).catch(reportFailure("Failed to move items")),
    },
  ];
}

function copyItem(imageIds: number[]): MenuItem {
  return {
    type: "action",
    label: imageIds.length > 1 ? `Copy ${imageIds.length} images` : "Copy",
    shortcut: "Ctrl+C",
    onClick: () => void copyImages(imageIds),
  };
}

function selectionItems(): MenuItem[] {
  const { imageIds, folderIds } = getSelection();
  const total = imageIds.length + folderIds.length;
  const { playlistImagesSet } = usePlaylistStore.getState();
  const hasFolders = folderIds.length > 0;
  const canAdd = hasFolders || imageIds.some((id) => !playlistImagesSet.has(id));
  const canRemove =
    playlistImagesSet.size > 0 && (hasFolders || imageIds.some((id) => playlistImagesSet.has(id)));

  const items: MenuItem[] = [];
  if (canAdd) {
    items.push({
      type: "action",
      label: "Add to playlist",
      onClick: async () => {
        const ids = await getSelectedImageIds();
        if (ids.length > 0) usePlaylistStore.getState().addImagesToPlaylist(ids);
      },
    });
  }
  if (canRemove) {
    items.push({
      type: "action",
      label: "Remove from playlist",
      onClick: async () => {
        const ids = await getSelectedImageIds();
        if (ids.length > 0) usePlaylistStore.getState().removeImagesFromPlaylist(new Set(ids));
      },
    });
  }
  if (imageIds.length > 0) {
    items.push({
      type: "action",
      label: "Add to saved playlist…",
      onClick: () => {
        const modal = document.getElementById("AddToPlaylistModal") as HTMLDialogElement | null;
        modal?.showModal();
      },
    });
  }
  items.push(
    { type: "separator" },
    {
      type: "action",
      label: "Move to folder…",
      onClick: () => useFolderPickerStore.getState().open(imageIds, folderIds),
    },
    ...moveToParentItems(imageIds, folderIds),
  );
  if (imageIds.length > 0) {
    items.push(copyItem(imageIds), {
      type: "action",
      label: "Export to folder…",
      onClick: () =>
        void exportWallpapersFromRenderer(useImagesStore.getState().getSelectedImages()),
    });
  }
  items.push(
    { type: "separator" },
    { type: "action", label: "Unselect all", shortcut: "Esc", onClick: clearGallerySelection },
    {
      type: "action",
      label: `Delete ${total} ${hasFolders ? "item" : "image"}${total === 1 ? "" : "s"}`,
      shortcut: "Del",
      danger: true,
      onClick: () => void deleteItems(imageIds, folderIds),
    },
  );
  return items;
}

export function buildImageMenuItems(
  image: rendererImage,
  monitors: Monitor[],
  onSet: () => void,
  onRename: () => void,
): MenuItem[] {
  const { imageIds, folderIds } = getSelection();
  if (imageIds.includes(image.id) && imageIds.length + folderIds.length > 1) {
    return selectionItems();
  }

  const mediaType = (image.media_type || "image").toLowerCase();
  const isInPlaylist = usePlaylistStore.getState().playlistImagesSet.has(image.id);

  const more: MenuItem[] = [
    {
      type: "action",
      label: "Copy image path",
      onClick: () => void navigator.clipboard.writeText(toFilesystemPath(image.path)),
    },
    {
      type: "action",
      label: "Open in file manager",
      onClick: () => void window.API_RENDERER.revealInFileManager(image.path),
    },
    {
      type: "action",
      label: "Export to folder…",
      onClick: () => void exportWallpapersFromRenderer([image]),
    },
    ...moveToParentItems([image.id], []),
  ];
  if (image.colors?.length) {
    more.unshift({
      type: "action",
      label: "Show similar palette",
      onClick: () => {
        const images = useImagesStore.getState();
        images.setFilters({ ...images.filters, paletteSimilarToId: image.id });
        useImagesStore.getState().fetchPage(1);
      },
    });
  }

  return [
    { type: "action", label: "Set as wallpaper", shortcut: "Enter", onClick: onSet },
    {
      type: "submenu",
      label: "Set on",
      children: buildWallpaperSubmenu(
        monitors,
        (monitor, mode) => {
          void daemonClient.setWallpaper(image.id, monitor, mode).catch(notifyWallpaperApplyFailed);
        },
        undefined,
        { allowExtend: mediaType === "image" || mediaType === "gif" },
      ),
    },
    isInPlaylist
      ? {
          type: "action",
          label: "Remove from playlist",
          onClick: () => usePlaylistStore.getState().removeImagesFromPlaylist(new Set([image.id])),
        }
      : {
          type: "action",
          label: "Add to playlist",
          onClick: () => usePlaylistStore.getState().addImagesToPlaylist([image.id]),
        },
    { type: "separator" },
    {
      type: "action",
      label: "Edit details",
      onClick: () => useImageDetailStore.getState().open(image as unknown as Image),
    },
    { type: "action", label: "Rename", shortcut: "F2", onClick: onRename },
    copyItem([image.id]),
    {
      type: "action",
      label: "Move to folder…",
      onClick: () => useFolderPickerStore.getState().open([image.id]),
    },
    { type: "submenu", label: "More", children: more },
    { type: "separator" },
    {
      type: "action",
      label: "Delete",
      shortcut: "Del",
      danger: true,
      onClick: () => void deleteItems([image.id], []),
    },
  ];
}

export function buildPlaylistCardMenuItems(monitors: Monitor[]): MenuItem[] {
  const ids = selectedStripIds();
  const count = ids.length > 1 ? ` ${ids.length} images` : "";
  const moveTo = (label: string, insertAt: number): MenuItem => ({
    type: "action",
    label,
    onClick: () => {
      const { playlist, movePlaylistArrayOrder } = usePlaylistStore.getState();
      movePlaylistArrayOrder(
        movePlaylistImages(
          playlist.images,
          new Set(ids),
          insertAt,
          playlist.configuration.type === "time_of_day",
        ),
      );
    },
  });

  const single: MenuItem[] = [
    {
      type: "action",
      label: canPlayFromImage() ? "Play from here" : "Set as wallpaper",
      shortcut: "Enter",
      onClick: () => void playFromImage(ids[0]!),
    },
    {
      type: "submenu",
      label: "Set on",
      children: buildWallpaperSubmenu(monitors, (monitor, mode) => {
        void daemonClient.setWallpaper(ids[0]!, monitor, mode).catch(notifyWallpaperApplyFailed);
      }),
    },
    { type: "separator" },
  ];

  return [
    ...(ids.length === 1 ? single : []),
    moveTo("Move to start", 0),
    moveTo("Move to end", Infinity),
    { type: "separator" },
    copyItem(ids),
    { type: "separator" },
    {
      type: "action",
      label: `Remove${count || " from playlist"}`,
      shortcut: "Del",
      danger: true,
      onClick: () => usePlaylistStore.getState().removeImagesFromPlaylist(new Set(ids)),
    },
  ];
}

export function buildGalleryMenuItems(): MenuItem[] {
  const { imageIds, folderIds } = getSelection();
  if (imageIds.length + folderIds.length > 0) return selectionItems();

  const importItem = (label: string, action: "file" | "folder" | "video" | "web"): MenuItem => ({
    type: "action",
    label,
    onClick: () => void openImagesStore.getState().openImages({ action }),
  });

  return [
    {
      type: "action",
      label: "New folder",
      onClick: async () => {
        const currentFolderId = useFoldersStore.getState().currentFolderId;
        try {
          const { id } = await useFoldersStore
            .getState()
            .createFolder("New folder", currentFolderId);
          if (useFoldersStore.getState().currentFolderId !== currentFolderId) return;
          useFoldersStore.setState({ createdFolderId: id, renamingFolderId: id });
          if (useImagesStore.getState().currentPage !== 1) useImagesStore.getState().fetchPage(1);
        } catch {
          useToastStore.getState().addToast("Failed to create folder", "error");
        }
      },
    },
    {
      type: "submenu",
      label: "Import",
      children: [
        importItem("Images", "file"),
        importItem("Folder", "folder"),
        importItem("Videos", "video"),
        importItem("Web wallpaper", "web"),
      ],
    },
    { type: "separator" },
    {
      type: "action",
      label: "Select page",
      shortcut: "Ctrl+A",
      onClick: () => useImagesStore.getState().selectAllImagesInCurrentPage(),
    },
    {
      type: "action",
      label: "Select all pages",
      onClick: () => useImagesStore.getState().selectAllImagesInGallery(),
    },
    { type: "separator" },
    {
      type: "submenu",
      label: "Images per page",
      children: [10, 20, 30, 50, 75, 100, 150, 200].map((count) => ({
        type: "action" as const,
        label: String(count),
        onClick: () => {
          void daemonClient.updateConfigSection("app", { images_per_page: count }).then(() => {
            useImagesStore.setState({ perPage: count });
            useImagesStore.getState().fetchPage(1);
          });
        },
      })),
    },
  ];
}

export function buildFolderMenuItems(folder: Folder, onRename: () => void): MenuItem[] {
  const { imageIds, folderIds } = getSelection();
  if (folderIds.includes(folder.id) && imageIds.length + folderIds.length > 1) {
    return selectionItems();
  }

  const items: MenuItem[] = [
    {
      type: "action",
      label: "Open",
      shortcut: "Enter",
      onClick: () => {
        openFolder(folder.id);
      },
    },
    {
      type: "action",
      label: "Rename",
      shortcut: "F2",
      onClick: onRename,
    },
    {
      type: "action",
      label: "Move to folder…",
      onClick: () => useFolderPickerStore.getState().open([], [folder.id]),
    },
    { type: "separator" },
    {
      type: "action",
      label: "Add to playlist",
      onClick: async () => {
        const ids = await getAllImageIdsInFolder(folder.id);
        if (ids.length > 0) usePlaylistStore.getState().addImagesToPlaylist(ids);
      },
    },
    {
      type: "action",
      label: "Remove from playlist",
      onClick: async () => {
        const ids = await getAllImageIdsInFolder(folder.id);
        if (ids.length > 0) usePlaylistStore.getState().removeImagesFromPlaylist(new Set(ids));
      },
    },
    { type: "separator" },
    {
      type: "action",
      label: "Delete, keep contents",
      danger: true,
      onClick: async () => {
        const confirmed = await confirmDialog({
          title: "Delete folder",
          message: `Delete "${folder.name}"? Images will be moved to the parent level.`,
          confirmLabel: "Delete folder",
          danger: true,
        });
        if (!confirmed) return;
        await useFoldersStore.getState().deleteFolder(folder.id, "keep_contents");
        const fid = useFoldersStore.getState().currentFolderId;
        useImagesStore.getState().fetchPage(1, {
          folder_id: fid === null ? "root" : fid,
        });
      },
    },
    {
      type: "action",
      label: "Delete with contents",
      shortcut: "Del",
      danger: true,
      onClick: async () => {
        const confirmed = await confirmDialog({
          title: "Delete folder and all contents",
          message: `Delete "${folder.name}" and ALL images inside it? This cannot be undone.`,
          confirmLabel: "Delete everything",
          danger: true,
        });
        if (!confirmed) return;
        await useFoldersStore.getState().deleteFolder(folder.id, "delete_all");
        const fid = useFoldersStore.getState().currentFolderId;
        useImagesStore.getState().fetchPage(1, {
          folder_id: fid === null ? "root" : fid,
        });
      },
    },
  ];

  return items;
}

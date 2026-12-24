import { daemonClient } from "@/client";
import { useFoldersStore, type FolderSpot } from "../stores/foldersStore";
import { useImagesStore } from "../stores/images";
import { usePlaylistStore } from "../stores/playlist";

function currentSpot(): FolderSpot {
  return {
    folderId: useFoldersStore.getState().currentFolderId,
    page: useImagesStore.getState().currentPage,
    scrollTop: document.querySelector("[data-gallery-scroll]")?.scrollTop ?? 0,
  };
}

function goTo(spot: FolderSpot) {
  useFoldersStore.getState().navigateToFolder(spot.folderId);
  useFoldersStore.setState({ restoreSpot: spot });
  useImagesStore.getState().fetchPage(spot.page, { folder_id: spot.folderId ?? "root" });
}

export function openFolder(folderId: number | null) {
  const { currentFolderId, backSpots } = useFoldersStore.getState();
  if (folderId === currentFolderId) return;
  useFoldersStore.setState({ backSpots: [...backSpots, currentSpot()], forwardSpots: [] });
  goTo({ folderId, page: 1, scrollTop: 0 });
}

export function stepBack() {
  const { backSpots, forwardSpots } = useFoldersStore.getState();
  const spot = backSpots.at(-1);
  if (!spot) return;
  useFoldersStore.setState({
    backSpots: backSpots.slice(0, -1),
    forwardSpots: [...forwardSpots, currentSpot()],
  });
  goTo(spot);
}

export function stepForward() {
  const { backSpots, forwardSpots } = useFoldersStore.getState();
  const spot = forwardSpots.at(-1);
  if (!spot) return;
  useFoldersStore.setState({
    backSpots: [...backSpots, currentSpot()],
    forwardSpots: forwardSpots.slice(0, -1),
  });
  goTo(spot);
}

export function clearGallerySelection() {
  useImagesStore.getState().clearSelection();
  useFoldersStore.setState({ selectedFolderIds: new Set() });
  usePlaylistStore.setState({ selectedIds: new Set() });
}

export function selectedStripIds(): number[] {
  const { playlist, selectedIds } = usePlaylistStore.getState();
  return playlist.images.flatMap((img) => (selectedIds.has(img.image_id) ? [img.image_id] : []));
}

export function selectStripImage(imageId: number, isMulti: boolean) {
  const selectedIds = new Set(isMulti ? usePlaylistStore.getState().selectedIds : []);
  if (!selectedIds.delete(imageId)) selectedIds.add(imageId);
  clearGallerySelection();
  usePlaylistStore.setState({ selectedIds });
}

export function selectOnlyImage(imageId: number) {
  clearGallerySelection();
  useImagesStore.getState().setSelectedImages(new Set([imageId]));
}

export async function moveItems(
  imageIds: number[],
  folderIds: number[],
  destination: number | null,
) {
  const folders = useFoldersStore.getState();
  try {
    if (imageIds.length > 0) await folders.moveImagesToFolder(imageIds, destination);
    await Promise.all(
      folderIds.map((id) => daemonClient.updateFolder(id, { parent_id: destination })),
    );
    clearGallerySelection();
  } finally {
    if (destination !== null) folders.invalidateFolderPreview(destination);
    useImagesStore.getState().reQueryImages();
    void folders.fetchFolders(useFoldersStore.getState().currentFolderId);
  }
}

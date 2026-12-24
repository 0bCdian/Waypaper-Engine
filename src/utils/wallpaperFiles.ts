import type { DragItem } from "../stores/dragStore";
import { getAllImageIdsInFolder } from "../stores/foldersStore";
import { useImagesStore } from "../stores/images";
import { useToastStore } from "../stores/toastStore";
import type { rendererImage } from "../types/rendererTypes";

export function toFilesystemPath(path: string): string {
  if (path?.startsWith("atom://")) return `/${path.slice("atom://".length)}`;
  return path;
}

const filePath = (image: rendererImage) =>
  toFilesystemPath((image.media_type === "web" && image.web_meta?.package_root) || image.path);

async function loadImages(imageIds: number[]): Promise<rendererImage[]> {
  await useImagesStore.getState().fetchMissingImages(imageIds);
  const { imagesMap } = useImagesStore.getState();
  return imageIds.flatMap((id) => imagesMap.get(id) ?? []);
}

export async function loadDraggedImages(items: readonly DragItem[]): Promise<rendererImage[]> {
  const ids = await Promise.all(
    items.map((item) => (item.kind === "folder" ? getAllImageIdsInFolder(item.id) : [item.id])),
  );
  return loadImages([...new Set(ids.flat())]);
}

export const filePaths = (images: rendererImage[]) => images.map(filePath);

export function isLibraryFile(path: string): boolean {
  return useImagesStore
    .getState()
    .imagesMap.values()
    .some((image) => filePath(image) === path);
}

export async function copyImages(imageIds: number[]) {
  const { addToast } = useToastStore.getState();
  try {
    const paths = filePaths(await loadImages(imageIds));
    await window.API_RENDERER.copyFiles(paths);
    addToast(`Copied ${paths.length} image${paths.length === 1 ? "" : "s"}`, "success", 2000);
  } catch {
    addToast("Failed to copy images", "error");
  }
}

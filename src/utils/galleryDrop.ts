import openImagesStore from "../stores/openImagesStore";
import { useFoldersStore } from "../stores/foldersStore";
import { notifyWebWallpaperImportFailed } from "./daemonUserFacingError";
import { logger } from "./logger";
import { isLibraryFile } from "./wallpaperFiles";
import { IMAGE_EXTENSIONS, VIDEO_EXTENSIONS } from "../../shared/mediaExtensions";
import { daemonClient } from "@/client";

const MEDIA_EXTENSIONS = new Set(
  [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS].map((ext) => `.${ext}`),
);

function fileBasename(filePath: string): string {
  const i = Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\"));
  return i >= 0 ? filePath.slice(i + 1) : filePath;
}

export type DroppedFileClassification = {
  mediaPaths: string[];
  manifestPaths: string[];
  shadertoyPaths: string[];
  otherPaths: string[];
};

function classifyDroppedPath(filePath: string): {
  kind: "media" | "manifest" | "shadertoy" | "other";
} {
  const base = fileBasename(filePath).toLowerCase();
  if (base === "waypaper.json" || base === "project.json") return { kind: "manifest" };
  const dot = filePath.lastIndexOf(".");
  const ext = dot >= 0 ? filePath.slice(dot).toLowerCase() : "";
  if (MEDIA_EXTENSIONS.has(ext)) return { kind: "media" };
  if (ext === ".json") return { kind: "shadertoy" };
  return { kind: "other" };
}

export function collectDroppedPaths(
  e: React.DragEvent,
): DroppedFileClassification & { urls: string[] } {
  const files = e.dataTransfer.files;
  const uriList = e.dataTransfer.getData("text/uri-list");
  const textPlain = e.dataTransfer.getData("text/plain");

  const mediaPaths: string[] = [];
  const manifestPaths: string[] = [];
  const shadertoyPaths: string[] = [];
  const otherPaths: string[] = [];

  function addPath(filePath: string) {
    if (isLibraryFile(filePath)) return;
    const { kind } = classifyDroppedPath(filePath);
    if (kind === "media") mediaPaths.push(filePath);
    else if (kind === "manifest") manifestPaths.push(filePath);
    else if (kind === "shadertoy") shadertoyPaths.push(filePath);
    else otherPaths.push(filePath);
  }

  for (const file of Array.from(files ?? [])) {
    let filePath: string | undefined;
    try {
      filePath = window.API_RENDERER.getPathForFile(file);
    } catch {
      /* not available */
    }
    if (filePath) addPath(filePath);
  }

  // Fallback for Linux file managers (Nautilus/GTK) that deliver dropped files
  // as file:// URIs instead of populating dataTransfer.files.
  if (
    mediaPaths.length === 0 &&
    manifestPaths.length === 0 &&
    shadertoyPaths.length === 0 &&
    otherPaths.length === 0
  ) {
    const rawUri = uriList || textPlain || "";
    const fileUris = rawUri.split(/\r?\n/).flatMap((u) => {
      const t = u.trim();
      return t.startsWith("file://") ? [t] : [];
    });
    for (const uri of fileUris) {
      addPath(decodeURIComponent(uri.replace(/^file:\/\//, "")));
    }
  }

  const rawUrl = uriList || textPlain || "";
  const urls = rawUrl.split(/\r?\n/).flatMap((u) => {
    const t = u.trim();
    return t.startsWith("http://") || t.startsWith("https://") ? [t] : [];
  });

  return { mediaPaths, manifestPaths, shadertoyPaths, otherPaths, urls };
}

export async function importMediaDrop(
  mediaPaths: string[],
  manifestPaths: string[],
  otherPaths: string[],
): Promise<void> {
  const folderId = useFoldersStore.getState().currentFolderId ?? undefined;
  for (const p of manifestPaths) {
    void daemonClient.importWebWallpaper(p, folderId).catch((err) => {
      logger.error("Web wallpaper import failed:", p, err);
      notifyWebWallpaperImportFailed(p, err);
    });
  }
  if (mediaPaths.length > 0) {
    await daemonClient.importImages(mediaPaths, folderId);
  }
  for (const p of otherPaths) {
    void openImagesStore.getState().importDroppedDirectory(p);
  }
}

export async function downloadAndImportUrls(urls: string[]): Promise<void> {
  const folderId = useFoldersStore.getState().currentFolderId ?? undefined;
  const results = await Promise.all(
    urls.map(async (url) => {
      try {
        return await window.API_RENDERER.downloadUrl(url);
      } catch (err) {
        logger.error("Failed to download URL:", url, err);
        return null;
      }
    }),
  );
  const downloadedPaths = results.filter((p): p is string => p !== null);
  if (downloadedPaths.length > 0) {
    await daemonClient.importImages(downloadedPaths, folderId);
  }
}

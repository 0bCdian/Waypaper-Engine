import { toAtomUrl } from "./atomProtocol";
import { goDaemonClient } from "./goDaemonClient";
import { logger } from "./logger";
import type { Image, ImageQueryParams, UpdateImageRequest } from "./daemon-go-types";

const images = goDaemonClient.images;
const wallpaper = goDaemonClient.wallpaper;
const playlists = goDaemonClient.playlists;
const folders = goDaemonClient.folders;
const monitors = goDaemonClient.monitors;
const control = goDaemonClient.control;

function withAtomPaths(image: Image): Image {
  const thumbnails = Object.fromEntries(
    Object.entries(image.thumbnails ?? {}).map(([size, path]) => [size, path && toAtomUrl(path)]),
  ) as Image["thumbnails"];
  return {
    ...image,
    path: image.path && toAtomUrl(image.path),
    preview_path: image.preview_path && toAtomUrl(image.preview_path),
    thumbnails,
  };
}

const daemonApi = {
  getImages: async (params?: ImageQueryParams) => {
    const page = await images.getImages(params);
    return { ...page, data: page.data.map(withAtomPaths) };
  },
  getImage: async (id: number) => withAtomPaths(await images.getImage(id)),
  ensureBrowserPreview: async (id: number, force?: boolean) =>
    withAtomPaths(await images.ensureBrowserPreview(id, force)),
  importImages: images.importImages.bind(images),
  importWebWallpaper: async (path: string, folderId?: number | null) =>
    withAtomPaths(await images.importWebWallpaper(path, folderId)),
  cancelImport: images.cancelImport.bind(images),
  deleteImages: images.deleteImages.bind(images),
  updateImage: async (id: number, update: UpdateImageRequest) =>
    withAtomPaths(await images.updateImage(id, update)),
  getImageTags: images.getImageTags.bind(images),
  getImageHistory: images.getImageHistory.bind(images),
  clearImageHistory: images.clearImageHistory.bind(images),

  getCurrentWallpapers: wallpaper.getCurrentWallpapers.bind(wallpaper),
  setWallpaper: wallpaper.setWallpaper.bind(wallpaper),
  setRandomWallpaper: wallpaper.setRandomWallpaper.bind(wallpaper),

  getPlaylists: playlists.getPlaylists.bind(playlists),
  getPlaylist: playlists.getPlaylist.bind(playlists),
  createPlaylist: playlists.createPlaylist.bind(playlists),
  updatePlaylist: playlists.updatePlaylist.bind(playlists),
  deletePlaylist: playlists.deletePlaylist.bind(playlists),
  startPlaylist: playlists.startPlaylist.bind(playlists),
  stopPlaylist: playlists.stopPlaylist.bind(playlists),
  pausePlaylist: playlists.pausePlaylist.bind(playlists),
  resumePlaylist: playlists.resumePlaylist.bind(playlists),
  nextPlaylistImage: playlists.nextPlaylistImage.bind(playlists),
  jumpToPlaylistImage: playlists.jumpToPlaylistImage.bind(playlists),
  previousPlaylistImage: playlists.previousPlaylistImage.bind(playlists),
  getActivePlaylists: playlists.getActivePlaylists.bind(playlists),

  getFolders: folders.getFolders.bind(folders),
  getFolderPath: folders.getFolderPath.bind(folders),
  createFolder: folders.createFolder.bind(folders),
  updateFolder: folders.updateFolder.bind(folders),
  deleteFolder: folders.deleteFolder.bind(folders),
  moveImagesToFolder: folders.moveImagesToFolder.bind(folders),

  getMonitors: monitors.getMonitors.bind(monitors),

  getThemes: control.getThemes.bind(control),
  getConfig: control.getConfig.bind(control),
  updateConfig: control.updateConfig.bind(control),
  updateConfigSection: control.updateConfigSection.bind(control),
  getBackendConfig: control.getBackendConfig.bind(control),
  updateBackendConfig: control.updateBackendConfig.bind(control),
  resetAllConfig: control.resetAllConfig.bind(control),
  resetBackendConfig: control.resetBackendConfig.bind(control),
  getBackends: control.getBackends.bind(control),
  activateBackend: control.activateBackend.bind(control),
};

export type DaemonApi = typeof daemonApi;

/** Runs a call named by the page, which may only reach the entries of `daemonApi`. */
export async function callDaemonApi(name: string, args: unknown[]): Promise<unknown> {
  if (!Object.hasOwn(daemonApi, name)) {
    throw new Error(`unknown daemon call: ${name}`);
  }
  const call = daemonApi[name as keyof DaemonApi] as (...args: unknown[]) => Promise<unknown>;
  try {
    return await call(...args);
  } catch (error) {
    logger.error({ err: error, call: name }, "Daemon request failed");
    throw error;
  }
}

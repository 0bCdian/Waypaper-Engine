import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { EventType } from "./daemon-go-types";
import type { MultipassPayload } from "../src/shaderStudio/buildWallpaperPackage";
import type { DaemonApi } from "./daemonApi";
import { unwrapIPCResponse } from "./ipcEnvelope";
import type { openFileAction } from "../shared/types";

function invokeWrapped<T>(channel: string, ...args: unknown[]): Promise<T> {
  return ipcRenderer.invoke(channel, ...args).then((response: unknown) => {
    return unwrapIPCResponse<T>(channel, response);
  });
}

const daemonCallNames: Record<keyof DaemonApi, true> = {
  getImages: true,
  getImage: true,
  ensureBrowserPreview: true,
  importImages: true,
  importWebWallpaper: true,
  cancelImport: true,
  deleteImages: true,
  updateImage: true,
  getImageTags: true,
  getImageHistory: true,
  clearImageHistory: true,
  getCurrentWallpapers: true,
  setWallpaper: true,
  setRandomWallpaper: true,
  getPlaylists: true,
  getPlaylist: true,
  createPlaylist: true,
  updatePlaylist: true,
  deletePlaylist: true,
  startPlaylist: true,
  stopPlaylist: true,
  pausePlaylist: true,
  resumePlaylist: true,
  nextPlaylistImage: true,
  jumpToPlaylistImage: true,
  previousPlaylistImage: true,
  getActivePlaylists: true,
  getFolders: true,
  getFolderPath: true,
  createFolder: true,
  updateFolder: true,
  deleteFolder: true,
  moveImagesToFolder: true,
  getMonitors: true,
  getThemes: true,
  getConfig: true,
  updateConfig: true,
  updateConfigSection: true,
  getBackendConfig: true,
  updateBackendConfig: true,
  resetAllConfig: true,
  resetBackendConfig: true,
  getBackends: true,
  activateBackend: true,
};

const daemonCalls = Object.fromEntries(
  Object.keys(daemonCallNames).map((name) => [
    name,
    (...args: unknown[]) => ipcRenderer.invoke("daemon", name, ...args),
  ]),
) as DaemonApi;

const electronAPI = {
  goDaemon: {
    ...daemonCalls,

    // EVENT LISTENERS (SSE events forwarded via IPC)
    // Returns a disposer function that removes the listener when called.
    // contextBridge does not preserve function identity, so the classic
    // on/off(callback) pattern cannot work. The disposer captures the
    // exact wrapper reference in the preload closure.
    on: (event: EventType, callback: (data: unknown) => void): (() => void) => {
      const channel = `go-daemon-event-${event}`;
      const wrapper = (_: Electron.IpcRendererEvent, data: unknown) => callback(data);
      ipcRenderer.on(channel, wrapper);
      return () => {
        ipcRenderer.off(channel, wrapper);
      };
    },
  },

  exitApp: () => invokeWrapped<void>("exit-app"),

  getDaemonStatus: () => invokeWrapped<{ isRunning: boolean }>("get-daemon-status"),
  restartDaemon: () => invokeWrapped<void>("restart-daemon"),
  startDaemon: () => invokeWrapped<void>("start-daemon"),
  stopDaemon: () => invokeWrapped<void>("stop-daemon"),

  wallhaven: {
    search: (params: Record<string, string>): Promise<unknown> =>
      invokeWrapped("wallhaven-search", params),

    getWallpaper: (id: string): Promise<unknown> => invokeWrapped("wallhaven-wallpaper", id),

    testApiKey: (apiKey: string): Promise<unknown> => invokeWrapped("wallhaven-test-key", apiKey),

    download: (imageUrl: string): Promise<string> => invokeWrapped("wallhaven-download", imageUrl),
  },

  getPathForFile: (file: File): string => webUtils.getPathForFile(file),

  downloadUrl: (url: string): Promise<string> => invokeWrapped("download-url", url),

  openFiles: (action: openFileAction) =>
    invokeWrapped<{
      files: string[];
      webRoots?: string[];
      folderName?: string;
    }>("openFiles", action),

  writeShaderWebWallpaperPackage: (
    payload:
      | {
          kind?: "single";
          shader: string;
          title: string;
          mode: "temp" | "export";
          previewPngBuffers?: Uint8Array[];
          previewFps?: number;
        }
      | {
          kind: "multipass";
          multipass: MultipassPayload;
          title: string;
          mode: "temp" | "export";
          previewPngBuffers?: Uint8Array[];
          previewFps?: number;
        },
  ): Promise<{ canceled: boolean; packageDir: string }> =>
    invokeWrapped("write-shader-web-wallpaper-package", payload),

  scanDirectory: (
    dirPath: string,
  ): Promise<{ files: string[]; webRoots: string[]; folderName: string }> =>
    invokeWrapped("scan-directory", dirPath),

  handleOpenImages: (imagesObject: { files: string[]; folder_id?: number }) =>
    invokeWrapped<{ message: string }>("handleOpenImages", imagesObject),

  revealInFileManager: (path: string) => invokeWrapped<boolean>("reveal-in-file-manager", path),

  exportWallpapersToFolder: (
    items: Array<{
      id: number;
      name: string;
      path: string;
      media_type: string;
      package_root?: string | null;
    }>,
  ): Promise<{
    canceled: boolean;
    destination: string;
    exported: number;
    failed: number;
  }> => invokeWrapped("export-wallpapers-to-folder", items),

  copyFiles: (paths: string[]) => invokeWrapped<void>("copy-files", paths),

  startFileDrag: (payload: { paths: string[]; icon: string; scaleFactor: number }) =>
    invokeWrapped<void>("start-file-drag", payload),

  // LOGGING
  logToMain: (
    level: "debug" | "info" | "warn" | "error",
    message: string,
    data?: Record<string, unknown>,
  ): void => {
    ipcRenderer.send("log-to-main", { level, message, data });
  },
};

export type ElectronAPI = typeof electronAPI;

contextBridge.exposeInMainWorld("API_RENDERER", electronAPI);

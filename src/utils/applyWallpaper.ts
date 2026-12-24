import { daemonClient } from "@/client";
import { useActivePlaylistStore } from "../stores/activePlaylistStore";
import { useImagesStore } from "../stores/images";
import { useMonitorStore } from "../stores/monitors";
import { usePlaylistStore } from "../stores/playlist";
import { useToastStore } from "../stores/toastStore";
import { notifyWallpaperApplyFailed } from "./daemonUserFacingError";

export function applyToSelectedMonitors(imageId: number) {
  const { monitorSelection } = useMonitorStore.getState();
  const monitor =
    monitorSelection.selectedMonitors.length === 1 ? monitorSelection.selectedMonitors[0] : "*";
  const media = (
    useImagesStore.getState().imagesMap.get(imageId)?.media_type || "image"
  ).toLowerCase();
  const isExtendUnsupported = monitorSelection.mode === "extend" && media !== "image";
  if (isExtendUnsupported) {
    useToastStore
      .getState()
      .addToast(
        "Extend spans static images only. Using the same wallpaper on each display (clone).",
        "info",
        3200,
      );
  }
  void daemonClient
    .setWallpaper(imageId, monitor, isExtendUnsupported ? "clone" : monitorSelection.mode)
    .catch(notifyWallpaperApplyFailed);
}

export function canPlayFromImage() {
  const { playlist } = usePlaylistStore.getState();
  const { activePlaylist } = useActivePlaylistStore.getState();
  return (
    playlist.id != null &&
    activePlaylist?.playlist_id === playlist.id &&
    ["timer", "manual"].includes(playlist.configuration.type)
  );
}

export async function playFromImage(imageId: number) {
  const { playlist } = usePlaylistStore.getState();
  if (playlist.id == null || !canPlayFromImage()) {
    applyToSelectedMonitors(imageId);
    return;
  }
  try {
    const saved = await daemonClient.getPlaylist(playlist.id);
    if (saved.images.some((img) => img.image_id === imageId)) {
      await daemonClient.jumpToPlaylistImage(playlist.id, imageId);
    } else {
      applyToSelectedMonitors(imageId);
    }
  } catch (err) {
    notifyWallpaperApplyFailed(err);
  }
}

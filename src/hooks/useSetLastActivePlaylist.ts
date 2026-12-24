import { usePlaylistStore } from "../stores/playlist";
import { useImagesStore } from "../stores/images";
import { useMonitorStore } from "../stores/monitors";
import { useActivePlaylistStore } from "../stores/activePlaylistStore";
import type { rendererPlaylist } from "../types/rendererTypes";
import { useEffect } from "react";
import type { ActivePlaylistInstance } from "../../electron/daemon-go-types";
import { daemonClient } from "@/client";
import { combinationKey, updateUnsavedPlaylists } from "../utils/unsavedPlaylists";

export function monitorSetsMatch(selected: string[], playlistMonitors: string[]): boolean {
  if (selected.length !== playlistMonitors.length) return false;
  const a = new Set(selected);
  return playlistMonitors.every((m) => a.has(m));
}

/**
 * Syncs the strip and the player with the selected monitor combination: the playlist
 * running on exactly those monitors, else the new one being built there. Unsaved edits
 * survive until their playlist stops running there or another one starts; while the
 * daemon can't be reached nothing is dropped. `playlistsChanged` also rereads the
 * shown playlist, unless it has unsaved edits.
 */
export async function refreshActivePlaylist({ playlistsChanged = false } = {}): Promise<void> {
  const selection = useMonitorStore.getState().monitorSelection;
  const { selectedMonitors } = selection;
  const combination = combinationKey(selectedMonitors);
  const isStale = () => useMonitorStore.getState().monitorSelection !== selection;

  let activePlaylists: ActivePlaylistInstance[];
  try {
    activePlaylists = (await daemonClient.getActivePlaylists()) ?? [];
  } catch {
    if (!isStale()) usePlaylistStore.getState().showCombination(combination);
    return;
  }
  if (isStale()) return;

  const runningOn = (monitors: string[]) =>
    activePlaylists.find((ap) => monitorSetsMatch(monitors, ap.monitors));
  const match = combination === null ? activePlaylists[0] : runningOn(selectedMonitors);

  usePlaylistStore.getState().showCombination(combination);
  const connected = new Set(useMonitorStore.getState().monitorsList.map((m) => m.name));
  updateUnsavedPlaylists((monitors, unsaved) => {
    // A playlist waiting for an unplugged monitor has not been stopped.
    const waiting = monitors.some((name) => !connected.has(name));
    return waiting || runningOn(monitors)?.playlist_id === unsaved.id ? unsaved : null;
  });

  const { playlist, isDirty, clearPlaylist } = usePlaylistStore.getState();

  if (!match) {
    useActivePlaylistStore.getState().clear();
    if (combination === null || playlist.id != null) clearPlaylist();
    return;
  }

  useActivePlaylistStore.getState().setActivePlaylist(match);

  if (playlist.id === match.playlist_id && (isDirty || !playlistsChanged)) return;

  try {
    const fullPlaylist = await daemonClient.getPlaylist(match.playlist_id);
    if (isStale()) return;
    if (!fullPlaylist || !fullPlaylist.images || fullPlaylist.images.length < 1) {
      return;
    }
    const shown = usePlaylistStore.getState();
    if (shown.playlist.id === match.playlist_id && shown.isDirty) return;

    const currentPlaylist: rendererPlaylist = {
      id: fullPlaylist.id,
      name: fullPlaylist.name,
      configuration: fullPlaylist.configuration,
      images: fullPlaylist.images,
    };
    usePlaylistStore.getState().setPlaylist(currentPlaylist);
    await useImagesStore
      .getState()
      .fetchMissingImages(fullPlaylist.images.map((img) => img.image_id));
  } catch {
    // Playlist fetch failed — keep current state
  }
}

export function useSetLastActivePlaylist() {
  const monitorSelection = useMonitorStore((s) => s.monitorSelection);

  useEffect(() => {
    void refreshActivePlaylist();
  }, [monitorSelection]);

  useEffect(() => {
    const disposers = [
      daemonClient.on("playlist_started", () => {
        void refreshActivePlaylist();
      }),
      daemonClient.on("playlist_stopped", () => {
        void refreshActivePlaylist();
      }),
      daemonClient.on("playlist_paused", () => {
        void refreshActivePlaylist();
      }),
      daemonClient.on("playlist_resumed", () => {
        void refreshActivePlaylist();
      }),
      daemonClient.on("playlist_image_changed", () => {
        void refreshActivePlaylist();
      }),
      daemonClient.on("gallery_changed", (data: unknown) => {
        const payload = data as { domain?: string };
        if (payload?.domain === "playlists") {
          void refreshActivePlaylist({ playlistsChanged: true });
        }
      }),
    ];

    return () => {
      for (const d of disposers) d();
    };
  }, []);
}

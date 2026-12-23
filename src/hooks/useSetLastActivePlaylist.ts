import { usePlaylistStore } from "../stores/playlist";
import { useImagesStore } from "../stores/images";
import { useMonitorStore } from "../stores/monitors";
import { useActivePlaylistStore } from "../stores/activePlaylistStore";
import type { rendererPlaylist } from "../types/rendererTypes";
import { useEffect } from "react";
import type { ActivePlaylistInstance } from "../../electron/daemon-go-types";
import { daemonClient } from "@/client";

export function monitorSetsMatch(selected: string[], playlistMonitors: string[]): boolean {
  if (selected.length !== playlistMonitors.length) return false;
  const a = new Set(selected);
  return playlistMonitors.every((m) => a.has(m));
}

/**
 * Refetches the active playlist for the current monitor selection and syncs
 * usePlaylistStore / useActivePlaylistStore with the result. This is the same
 * logic useSetLastActivePlaylist's daemon-event listeners use to stay current;
 * useResyncOnReconnect calls it after an SSE reconnect or system resume, when
 * events published during the gap were dropped and never reached those listeners.
 */
export async function refreshActivePlaylist(): Promise<void> {
  const selection = useMonitorStore.getState().monitorSelection;
  const { selectedMonitors } = selection;
  const isStale = () => useMonitorStore.getState().monitorSelection !== selection;

  let activePlaylists: ActivePlaylistInstance[] | undefined;
  try {
    activePlaylists = await daemonClient.getActivePlaylists();
  } catch {
    return;
  }
  if (isStale()) return;

  if (!activePlaylists || activePlaylists.length === 0) {
    usePlaylistStore.getState().clearPlaylist();
    useActivePlaylistStore.getState().clear();
    return;
  }

  const match =
    selectedMonitors.length === 0
      ? activePlaylists[0]
      : activePlaylists.find((ap) => monitorSetsMatch(selectedMonitors, ap.monitors));

  if (!match) {
    usePlaylistStore.getState().clearPlaylist();
    useActivePlaylistStore.getState().clear();
    return;
  }

  useActivePlaylistStore.getState().setActivePlaylist(match);

  if (useActivePlaylistStore.getState().lastSyncedPlaylistId === match.playlist_id) return;

  try {
    const fullPlaylist = await daemonClient.getPlaylist(match.playlist_id);
    if (isStale()) return;
    if (!fullPlaylist || !fullPlaylist.images || fullPlaylist.images.length < 1) {
      return;
    }

    useActivePlaylistStore.getState().setLastSyncedPlaylistId(match.playlist_id);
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
        if (payload?.domain === "playlists") void refreshActivePlaylist();
      }),
    ];

    return () => {
      for (const d of disposers) d();
    };
  }, []);
}

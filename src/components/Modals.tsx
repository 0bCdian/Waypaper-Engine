import { useState, useEffect, useRef } from "react";
import { SettingsModal } from "./settings/SettingsModal";
import LoadPlaylistModal from "./playlist/LoadPlaylistModal";
import SavePlaylistModal from "./playlist/SavePlaylistModal";
import AddToPlaylistModal from "./playlist/AddToPlaylistModal";
import PlaylistConfigurationModal from "./playlist/PlaylistConfigurationModal";
import { usePlaylistStore } from "../stores/playlist";
import AdvancedFiltersModal from "./gallery/AdvancedFiltersModal";
import GalleryFilterCheatsheetModal from "./gallery/GalleryFilterCheatsheetModal";
import FolderImportModal from "./gallery/FolderImportModal";
import FolderPickerModal from "./gallery/FolderPickerModal";
import { useSettingsStore } from "../stores/settingsStore";
import { useModalStore } from "../stores/modalStore";
import Monitors from "./monitors/MonitorsModal";
import { useMonitorStore } from "../stores/monitors";
import type { Playlist } from "../../electron/daemon-go-types";
import { daemonClient } from "@/client";
import { useStartupIntroGateStore } from "../stores/startupIntroGateStore";

function Modals() {
  const alreadyShown = useRef(false);
  const [playlistsInDB, setPlaylistsInDB] = useState<Playlist[]>([]);
  const monitorsLoaded = useMonitorStore((s) => s.monitorsList.length > 0);
  const playlist = usePlaylistStore((s) => s.playlist);

  const config = useSettingsStore((s) => s.config);
  const introFinished = useStartupIntroGateStore((s) => s.introFinished);

  const reloadPlaylists = () => {
    void daemonClient.getPlaylists().then((playlists) => {
      setPlaylistsInDB(playlists);
    });
  };

  useEffect(() => {
    if (alreadyShown.current || !config) return;
    if (!config.app.show_monitor_modal_on_start) {
      alreadyShown.current = true;
      return;
    }
    if (!introFinished || !monitorsLoaded) return;
    alreadyShown.current = true;
    useModalStore.getState().open("monitors");
  }, [config, introFinished, monitorsLoaded]);

  useEffect(() => {
    reloadPlaylists();
  }, []);

  useEffect(() => {
    const dispose = daemonClient.on("gallery_changed", (data: unknown) => {
      const payload = data as { domain?: string; deleted_ids?: number[] };
      if (payload?.domain !== "playlists" && !payload?.deleted_ids) return;
      void daemonClient.getPlaylists().then((playlists) => {
        setPlaylistsInDB(playlists);
      });
    });
    return dispose;
  }, []);

  return (
    <>
      <SettingsModal />
      <LoadPlaylistModal playlistsInDB={playlistsInDB} onPlaylistChanged={reloadPlaylists} />
      <SavePlaylistModal onPlaylistChanged={reloadPlaylists} currentPlaylistName={playlist.name} />
      <AddToPlaylistModal playlistsInDB={playlistsInDB} onPlaylistChanged={reloadPlaylists} />
      <PlaylistConfigurationModal />
      <AdvancedFiltersModal />
      <GalleryFilterCheatsheetModal />
      <FolderImportModal />
      <FolderPickerModal />
      <Monitors />
    </>
  );
}

export default Modals;

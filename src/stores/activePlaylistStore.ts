import { create } from "zustand";
import type { ActivePlaylistInstance } from "../../electron/daemon-go-types";

interface ActivePlaylistState {
  activePlaylist: ActivePlaylistInstance | null;
  setActivePlaylist: (playlist: ActivePlaylistInstance | null) => void;
  clear: () => void;
}

export const useActivePlaylistStore = create<ActivePlaylistState>()((set) => ({
  activePlaylist: null,
  setActivePlaylist: (playlist) => set({ activePlaylist: playlist }),
  clear: () => set({ activePlaylist: null }),
}));

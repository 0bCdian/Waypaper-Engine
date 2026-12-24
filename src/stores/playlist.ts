import { create } from "zustand";
import type { PlaylistImage, PlaylistConfigurationInput } from "../../electron/daemon-go-types";
import type { rendererPlaylist } from "../types/rendererTypes";
import { sortTimeOfDayPlaylistImages } from "../utils/playlistStripReorder";
import {
  readUnsavedPlaylists,
  storeUnsavedPlaylist,
  updateUnsavedPlaylists,
} from "../utils/unsavedPlaylists";

const configurationInitial: PlaylistConfigurationInput = {
  type: "timer",
  interval: 300,
  order: "ordered",
  always_start_on_first_image: false,
};

function nextFreeTime(taken: Set<number>, after: number): number {
  let time = after + 5;
  if (time >= 1440) {
    time -= 1439;
  }
  while (taken.has(time)) {
    time++;
  }
  return time;
}

const defaultPlaylistState: rendererPlaylist = {
  images: [],
  configuration: configurationInitial,
  name: "",
};

interface State {
  /** Key of the monitor combination the strip belongs to; null when no monitor is selected. */
  combination: string | null;
  playlist: rendererPlaylist;
  isDirty: boolean;
  playlistImagesSet: Set<number>;
  playlistImagesTimeSet: Set<number>;
  selectedIds: Set<number>;
  /** One-shot: scroll the strip to this image (set only from addImagesToPlaylist). */
  stripScrollToImageIdOnce: number | null;
}

interface Actions {
  addImagesToPlaylist: (imageIds: number[], insertAt?: number) => void;
  setConfiguration: (newConfiguration: PlaylistConfigurationInput) => void;
  setName: (newName: string) => void;
  movePlaylistArrayOrder: (newlyOrderedArray: PlaylistImage[]) => void;
  removeImagesFromPlaylist: (imageIds: Set<number>) => void;
  dropDeletedImages: (imageIds: number[]) => void;
  clearPlaylist: () => void;
  showCombination: (combination: string | null) => void;
  setPlaylist: (newPlaylist: rendererPlaylist) => void;
  updateImageTime: (imageId: number, oldTime: number | undefined, newTime: number) => void;
  clearStripScrollIntent: () => void;
}

export const usePlaylistStore = create<State & Actions>()((set, get) => ({
  combination: null,
  playlist: defaultPlaylistState,
  isDirty: false,
  playlistImagesSet: new Set<number>(),
  playlistImagesTimeSet: new Set<number>(),
  selectedIds: new Set<number>(),
  stripScrollToImageIdOnce: null,

  addImagesToPlaylist: (imageIds: number[], insertAt?: number) => {
    const playlistImagesSet = new Set(get().playlistImagesSet);
    const playlistImagesTimeSet = new Set(get().playlistImagesTimeSet);
    const currentPlaylist = get().playlist;
    const currentLen = currentPlaylist.images.length;

    const at = insertAt === undefined ? currentLen : Math.max(0, Math.min(insertAt, currentLen));

    if (currentPlaylist.configuration.type === "day_of_week") {
      const availableSpace = 7 - currentLen;
      if (availableSpace <= 0) return;
      imageIds = imageIds.slice(0, availableSpace);
    }

    const imagesToAdd: PlaylistImage[] = [];
    const date = new Date();
    let initialTimeStamp = Math.max(
      ...playlistImagesTimeSet,
      date.getHours() * 60 + date.getMinutes(),
    );

    for (const imageId of imageIds) {
      if (playlistImagesSet.has(imageId)) continue;

      initialTimeStamp = nextFreeTime(playlistImagesTimeSet, initialTimeStamp);

      playlistImagesSet.add(imageId);
      playlistImagesTimeSet.add(initialTimeStamp);

      imagesToAdd.push({
        image_id: imageId,
        time: initialTimeStamp,
      });
    }

    if (imagesToAdd.length === 0) {
      return;
    }

    set((state) => {
      const mergedBase = [...state.playlist.images];
      mergedBase.splice(at, 0, ...imagesToAdd);
      const merged =
        state.playlist.configuration.type === "time_of_day"
          ? sortTimeOfDayPlaylistImages(mergedBase)
          : mergedBase;
      const newPlaylist = { ...state.playlist, images: merged };
      const tailId = imagesToAdd.at(-1)?.image_id;
      return {
        playlist: newPlaylist,
        isDirty: true,
        playlistImagesSet,
        playlistImagesTimeSet,
        stripScrollToImageIdOnce: tailId != null ? tailId : null,
      };
    });
  },

  setConfiguration: (newConfiguration) => {
    set((state) => {
      let images = state.playlist.images;
      let playlistImagesTimeSet = state.playlistImagesTimeSet;
      let playlistImagesSet = state.playlistImagesSet;

      if (newConfiguration.type === "time_of_day" && images.length > 0) {
        const timeSet = new Set(state.playlistImagesTimeSet);
        const date = new Date();
        let initialTimeStamp = Math.max(...timeSet, date.getHours() * 60 + date.getMinutes());
        const newImages = images.map((img) => {
          if (img.time != null) {
            return img;
          }
          initialTimeStamp = nextFreeTime(timeSet, initialTimeStamp);
          timeSet.add(initialTimeStamp);
          return { ...img, time: initialTimeStamp };
        });
        images = sortTimeOfDayPlaylistImages(newImages);
        playlistImagesTimeSet = timeSet;
        playlistImagesSet = new Set(newImages.map((i) => i.image_id));
      }

      const newPlaylist = {
        ...state.playlist,
        configuration: newConfiguration,
        images,
      };
      return {
        playlist: newPlaylist,
        isDirty: true,
        playlistImagesTimeSet,
        playlistImagesSet,
      };
    });
  },

  setName: (newName) => {
    set((state) => {
      const newPlaylist = { ...state.playlist, name: newName };
      return { playlist: newPlaylist, isDirty: true };
    });
  },

  movePlaylistArrayOrder: (newlyOrderedArray) => {
    set((state) => {
      const newPlaylist = { ...state.playlist, images: newlyOrderedArray };
      return { playlist: newPlaylist, isDirty: true };
    });
  },

  removeImagesFromPlaylist: (imageIds) => {
    set((state) => {
      const newImagesSet = new Set(state.playlistImagesSet);
      const newTimesSet = new Set(state.playlistImagesTimeSet);

      const newImagesArray = state.playlist.images.filter((img) => {
        const shouldKeep = !imageIds.has(img.image_id);
        if (!shouldKeep) {
          newImagesSet.delete(img.image_id);
          if (img.time != null) {
            newTimesSet.delete(img.time);
          }
        }
        return shouldKeep;
      });

      const newPlaylist = { ...state.playlist, images: newImagesArray };
      return {
        playlist: newPlaylist,
        isDirty: true,
        playlistImagesSet: newImagesSet,
        playlistImagesTimeSet: newTimesSet,
        selectedIds: state.selectedIds.difference(imageIds),
      };
    });
  },

  dropDeletedImages: (imageIds) => {
    const deleted = new Set(imageIds);
    updateUnsavedPlaylists((_, unsaved) => {
      const images = unsaved.images.filter((img) => !deleted.has(img.image_id));
      return images.length > 0 || unsaved.id != null ? { ...unsaved, images } : null;
    });
    const { isDirty, playlistImagesSet, removeImagesFromPlaylist } = get();
    if (!imageIds.some((id) => playlistImagesSet.has(id))) return;
    removeImagesFromPlaylist(deleted);
    set({ isDirty });
  },

  clearPlaylist: () => {
    set(() => ({
      playlist: defaultPlaylistState,
      isDirty: false,
      playlistImagesSet: new Set<number>(),
      playlistImagesTimeSet: new Set<number>(),
      selectedIds: new Set<number>(),
      stripScrollToImageIdOnce: null,
    }));
  },

  showCombination: (combination) => {
    if (combination === get().combination) return;
    set({ combination: null });
    if (combination === null) return;
    const unsaved = readUnsavedPlaylists()[combination];
    get().clearPlaylist();
    if (unsaved) get().setPlaylist(unsaved);
    set({ combination, isDirty: unsaved !== undefined });
  },

  setPlaylist: (newPlaylist: rendererPlaylist) => {
    const newPlaylistImagesSet = new Set<number>();
    const newPlaylistImagesTimeSet = new Set<number>();
    const date = new Date();
    let initialTimeStamp = date.getHours() * 60 + date.getMinutes();

    const fixedImages = newPlaylist.images.map((img) => {
      newPlaylistImagesSet.add(img.image_id);
      if (img.time == null) {
        initialTimeStamp = nextFreeTime(newPlaylistImagesTimeSet, initialTimeStamp);
        const fixed = { ...img, time: initialTimeStamp };
        newPlaylistImagesTimeSet.add(initialTimeStamp);
        return fixed;
      }
      newPlaylistImagesTimeSet.add(img.time);
      return img;
    });

    let imagesOut = fixedImages;
    if (newPlaylist.configuration.type === "time_of_day") {
      imagesOut = sortTimeOfDayPlaylistImages(fixedImages);
    }

    const playlist = { ...newPlaylist, images: imagesOut };
    set(() => ({
      playlist,
      isDirty: false,
      playlistImagesSet: newPlaylistImagesSet,
      playlistImagesTimeSet: newPlaylistImagesTimeSet,
      stripScrollToImageIdOnce: null,
    }));
  },

  updateImageTime: (imageId, oldTime, newTime) => {
    set((state) => {
      const newTimeSet = new Set(state.playlistImagesTimeSet);
      if (oldTime != null) {
        newTimeSet.delete(oldTime);
      }
      newTimeSet.add(newTime);

      const newImages = state.playlist.images.map((img) =>
        img.image_id === imageId ? { ...img, time: newTime } : img,
      );

      const newPlaylist = { ...state.playlist, images: newImages };
      return {
        playlist: newPlaylist,
        isDirty: true,
        playlistImagesTimeSet: newTimeSet,
      };
    });
  },

  clearStripScrollIntent: () => set({ stripScrollToImageIdOnce: null }),
}));

usePlaylistStore.subscribe((state, previous) => {
  const { combination, playlist, isDirty } = state;
  if (
    combination === null ||
    (combination === previous.combination &&
      playlist === previous.playlist &&
      isDirty === previous.isDirty)
  ) {
    return;
  }
  storeUnsavedPlaylist(combination, isDirty ? playlist : null);
});

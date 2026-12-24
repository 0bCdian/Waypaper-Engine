import { create } from "zustand";

const STORAGE_KEY = "waypaper-gallery-zoom";

function applyZoom(zoom: number) {
  document.documentElement.style.setProperty("--wp-gallery-zoom", String(zoom));
}

const initialZoom = Number(localStorage.getItem(STORAGE_KEY)) || 1;
applyZoom(initialZoom);

export const useGalleryZoomStore = create<{ zoom: number; setZoom: (zoom: number) => void }>()(
  (set) => ({
    zoom: initialZoom,
    setZoom: (zoom) => {
      applyZoom(zoom);
      localStorage.setItem(STORAGE_KEY, String(zoom));
      set({ zoom });
    },
  }),
);

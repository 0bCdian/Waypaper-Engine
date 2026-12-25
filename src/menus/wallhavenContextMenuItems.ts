import type { MenuItem } from "../stores/contextMenuStore";
import type { WallhavenWallpaper } from "../stores/wallhavenStore";
import { useWallhavenStore } from "../stores/wallhavenStore";
import { usePlaylistStore } from "../stores/playlist";
import type { Monitor } from "../../electron/daemon-go-types";
import { buildWallpaperSubmenu } from "./sharedContextMenuHelpers";

export function buildWallhavenCardMenuItems(
  wp: WallhavenWallpaper,
  selectedCount: number,
  monitors: Monitor[],
): MenuItem[] {
  const items: MenuItem[] = [];

  if (selectedCount > 1) {
    items.push(...buildWallhavenSelectionItems(selectedCount));
    items.push({ type: "separator" });
  }

  const setLabel = wp.resolution ? `Set "${wp.id}" (${wp.resolution})` : `Set "${wp.id}"`;

  items.push(
    {
      type: "submenu",
      label: setLabel,
      children: buildWallpaperSubmenu(monitors, (mode, onMonitors) => {
        void useWallhavenStore.getState().downloadImportAndSet(wp, mode, onMonitors);
      }),
    },
    {
      type: "action",
      label: "Download to Gallery",
      onClick: () => {
        void useWallhavenStore.getState().downloadToGallery(wp);
      },
    },
    {
      type: "action",
      label: "Add to current playlist",
      disabled: usePlaylistStore.getState().playlist.images.length === 0,
      onClick: () => {
        void useWallhavenStore
          .getState()
          .downloadToGallery(wp)
          .then((imageId) => {
            if (imageId != null) {
              usePlaylistStore.getState().addImagesToPlaylist([imageId]);
            }
          });
      },
    },
    {
      type: "action",
      label: "Open on Wallhaven",
      onClick: () => {
        void window.open(wp.url, "_blank");
      },
    },
    {
      type: "action",
      label: "Copy Wallhaven URL",
      onClick: () => {
        void navigator.clipboard.writeText(wp.url);
      },
    },
  );

  return items;
}

function buildWallhavenSelectionItems(selectedCount: number): MenuItem[] {
  if (selectedCount === 0) return [];

  return [
    {
      type: "action",
      label: `Download ${selectedCount} selected to Gallery`,
      onClick: () => {
        void useWallhavenStore.getState().downloadSelected();
      },
    },
    {
      type: "action",
      label: "Select all in current view",
      onClick: () => {
        useWallhavenStore.getState().selectAllVisible();
      },
    },
    {
      type: "action",
      label: "Clear selection",
      onClick: () => {
        useWallhavenStore.getState().clearSelection();
      },
    },
  ];
}

export function buildWallhavenPageMenuItems(selectedCount: number): MenuItem[] {
  if (selectedCount > 0) return buildWallhavenSelectionItems(selectedCount);

  const { scrollMode, meta } = useWallhavenStore.getState();
  const items: MenuItem[] = [
    {
      type: "action",
      label: "Select all in current view",
      onClick: () => {
        useWallhavenStore.getState().selectAllVisible();
      },
    },
  ];
  if (scrollMode === "paginated") {
    items.push(
      { type: "separator" },
      {
        type: "submenu",
        label: "Images per page",
        children: [1, 2, 3, 4].map((requests) => ({
          type: "action" as const,
          label: String(requests * (meta?.per_page ?? 24)),
          onClick: () => useWallhavenStore.getState().setRequestsPerPage(requests),
        })),
      },
    );
  }
  return items;
}

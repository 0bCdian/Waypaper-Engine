import type { MenuItem } from "../stores/contextMenuStore";
import type { ImageHistoryEntry, Monitor } from "../../electron/daemon-go-types";
import { useHistoryStore } from "../stores/historyStore";
import { notifyWallpaperApplyFailed } from "../utils/daemonUserFacingError";
import { buildWallpaperSubmenu } from "./sharedContextMenuHelpers";
import { confirmDialog } from "../components/ui/ConfirmDialog";
import { daemonClient } from "@/client/index";

export async function confirmClearHistory() {
  const confirmed = await confirmDialog({
    title: "Clear wallpaper history",
    message: "Are you sure you want to delete all wallpaper history? This cannot be undone.",
    confirmLabel: "Clear all",
    danger: true,
  });
  if (confirmed) void useHistoryStore.getState().clearHistory();
}

export function buildHistoryEntryMenuItems(
  entry: ImageHistoryEntry,
  monitors: Monitor[],
): MenuItem[] {
  const modeLabel =
    entry.mode === "extend" ? "Extend" : entry.mode === "clone" ? "Clone" : "Individual";
  const monitorsLabel = entry.monitors.join(", ");

  return [
    {
      type: "submenu",
      label: `Set "${entry.image_name}"`,
      children: buildWallpaperSubmenu(
        monitors,
        (monitor, mode) => {
          void daemonClient
            .setWallpaper(entry.image_id, monitor, mode)
            .catch(notifyWallpaperApplyFailed);
        },
        [
          {
            type: "action",
            label: `Restore original (${modeLabel} on ${monitorsLabel})`,
            onClick: () => {
              void daemonClient
                .setWallpaper(entry.image_id, undefined, entry.mode, entry.monitors)
                .catch(notifyWallpaperApplyFailed);
            },
          },
          { type: "separator" },
        ],
      ),
    },
    {
      type: "action",
      label: "Copy image name",
      onClick: () => {
        void navigator.clipboard.writeText(entry.image_name);
      },
    },
    { type: "separator" },
    {
      type: "action",
      label: "Clear all history",
      danger: true,
      onClick: confirmClearHistory,
    },
  ];
}

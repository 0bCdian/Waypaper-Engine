import type { MenuItem } from "../stores/contextMenuStore";
import type { Monitor, MonitorMode } from "../../electron/daemon-go-types";

/**
 * Builds the common "set wallpaper" submenu: duplicate/extend across all
 * monitors plus one entry per individual monitor.
 *
 * @param prefixItems  Optional items placed before the standard entries
 *                     (e.g. "Restore original" in the history menu).
 */
export function buildWallpaperSubmenu(
  monitors: Monitor[],
  onSet: (monitor: string, mode: MonitorMode) => void,
  prefixItems?: MenuItem[],
  options?: { allowExtend?: boolean },
): MenuItem[] {
  const allowExtend = options?.allowExtend ?? true;
  const items: MenuItem[] = [];

  if (prefixItems?.length) {
    items.push(...prefixItems);
  }

  items.push(
    {
      type: "action",
      label: "Clone to all displays",
      onClick: () => onSet("*", "clone"),
    },
    {
      type: "action",
      label: "Stretch across displays",
      disabled: !allowExtend,
      onClick: () => onSet("*", "extend"),
    },
  );

  if (monitors.length > 0) {
    items.push({ type: "separator" });
    for (const monitor of monitors) {
      items.push({
        type: "action",
        label: monitor.name,
        onClick: () => onSet(monitor.name, "individual"),
      });
    }
  }

  return items;
}

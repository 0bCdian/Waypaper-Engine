import type { Monitor } from "../../../electron/daemon-go-types";
import { cn } from "@/utils/cn";
import { WallpaperPreview } from "./WallpaperPreview";
import type { LiveWallpapers } from "../../hooks/useLiveWallpapers";

interface props {
  monitor: Monitor;
  scale: number;
  isSelected: boolean;
  onToggle: () => void;
  monitorsList: Monitor[];
  /** Live per-monitor wallpaper state — fetched once by the modal. */
  live: LiveWallpapers;
}

/**
 * One monitor in the Choose Display modal: the selection chrome (click target,
 * border, name chip) wrapping a {@link WallpaperPreview} that faithfully
 * mirrors what is actually on that display, whatever is being selected.
 */
export function MonitorComponent({
  monitor,
  scale,
  isSelected,
  onToggle,
  monitorsList,
  live,
}: props) {
  const scaledWidth = monitor.width * scale;
  const scaledHeight = monitor.height * scale;
  const rectangleStyle: React.CSSProperties = {
    width: scaledWidth,
    height: scaledHeight,
    position: "relative",
    overflow: "hidden",
  };

  return (
    <div
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.currentTarget.click();
        }
      }}
      role="button"
      tabIndex={0}
      aria-label={`Select monitor ${monitor.name}`}
      className="relative cursor-pointer select-none rounded-lg"
      draggable={false}
    >
      <div
        draggable={false}
        data-selected={isSelected}
        style={rectangleStyle}
        className="border-[0.2rem] border-transparent transition-colors duration-200 data-[selected=true]:border-info"
      >
        <WallpaperPreview
          image={live.byMonitor.get(monitor.name) ?? null}
          mode={live.mode}
          monitor={monitor}
          monitors={monitorsList}
          loading={live.loading}
          scale={scale}
        />
        <div
          draggable={false}
          className={cn(
            "neo-monitor-chip absolute left-0 top-0 max-w-full truncate px-2 py-1 text-xs md:text-lg xl:text-3xl",
            "bg-base-content/70 font-mono text-base-100",
          )}
        >
          {monitor.name}
        </div>
      </div>
    </div>
  );
}

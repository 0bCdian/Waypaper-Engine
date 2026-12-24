import { useDraggable } from "@dnd-kit/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PLAYLIST_TYPES_TYPE } from "../../shared/types/playlist";
import { usePlaylistStore } from "../stores/playlist";
import { useImagesStore } from "../stores/images";
import { useMonitorStore } from "../stores/monitors";
import { useShallow } from "zustand/react/shallow";
import { m, useReducedMotion } from "framer-motion";
import useDebounceCallback from "../hooks/useDebounceCallback";
import type { PlaylistImage } from "../../electron/daemon-go-types";
import type { DragSourceData } from "../stores/dragStore";
import { useContextMenuStore } from "../stores/contextMenuStore";
import { useLiveWallpaperStore } from "../stores/liveWallpaperStore";
import { cn } from "../utils/cn";
import { Card } from "./ui/Card";
import { playFromImage } from "../utils/applyWallpaper";
import { buildPlaylistCardMenuItems } from "../utils/contextMenuItems";
import { selectStripImage } from "../utils/folderNavigation";
import { getThumbnailSrc } from "../utils/utilities";
import { STRIP_TRANSITION, miniPlaylistStripTileWidths } from "../utils/playlistMiniCardLayout";

const daysOfWeek = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function formatTime(totalMinutes: number): string {
  const minutes = totalMinutes % 60;
  const hours = (totalMinutes - minutes) / 60;
  const mm = minutes < 10 ? `0${minutes}` : `${minutes}`;
  const hh = hours < 10 ? `0${hours}` : `${hours}`;
  return `${hh}:${mm}`;
}

function MiniPlaylistCard({
  playlistImage,
  type,
  index,
  isLast,
  reorderSortingCriteria,
  isCurrentTrack,
  viewportCompact = false,
  isLifted,
  order,
  layoutKey,
}: {
  playlistImage: PlaylistImage;
  type: PLAYLIST_TYPES_TYPE;
  index: number;
  isLast: boolean;
  reorderSortingCriteria: () => void;
  isCurrentTrack: boolean;
  /** Shorter viewports (e.g. 1080p): narrower strip tiles + less vertical lift */
  viewportCompact?: boolean;
  isLifted: boolean;
  order: number | undefined;
  layoutKey: string;
}) {
  const { removeImagesFromPlaylist, playlistImagesTimeSet, updateImageTime } = usePlaylistStore(
    useShallow((s) => ({
      removeImagesFromPlaylist: s.removeImagesFromPlaylist,
      playlistImagesTimeSet: s.playlistImagesTimeSet,
      updateImageTime: s.updateImageTime,
    })),
  );
  const imagesMap = useImagesStore((s) => s.imagesMap);
  const isOnScreen = useLiveWallpaperStore((s) => s.displaysByImage.has(playlistImage.image_id));
  const isSelected = usePlaylistStore((s) => s.selectedIds.has(playlistImage.image_id));
  const reduceMotion = useReducedMotion();
  const openContextMenu = useContextMenuStore((s) => s.open);
  const monitorsList = useMonitorStore((s) => s.monitorsList);
  const [isInvalid, setIsInvalid] = useState(false);
  const [localTime, setLocalTime] = useState(() =>
    playlistImage.time != null ? formatTime(playlistImage.time) : "00:00",
  );
  const imageRef = useRef<HTMLImageElement>(null);

  const imageInfo = imagesMap.get(playlistImage.image_id);
  const imageName = imageInfo?.name || `Image #${playlistImage.image_id}`;
  const rawThumb = imageInfo ? getThumbnailSrc(imageInfo) : "";
  const imageSrc = rawThumb.trim() ? rawThumb : undefined;

  const dragData = useMemo<DragSourceData>(
    () => ({ type: "playlist-item", imageId: playlistImage.image_id }),
    [playlistImage.image_id],
  );
  const { ref: dragRef } = useDraggable({ id: `strip-${playlistImage.image_id}`, data: dragData });

  const day = daysOfWeek[index] ?? "";
  const text = isLast === undefined && index < 6 ? `${day}-Sunday` : day;

  const onRemove = () => {
    removeImagesFromPlaylist(new Set<number>().add(playlistImage.image_id));
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    if (!isSelected) selectStripImage(playlistImage.image_id, false);
    openContextMenu(e, buildPlaylistCardMenuItems(monitorsList));
  };

  const isOnControl = (e: React.SyntheticEvent) =>
    (e.target as Element).closest("button, input") !== null;

  const handleClick = (e: React.MouseEvent) => {
    if (isOnControl(e)) return;
    selectStripImage(playlistImage.image_id, e.ctrlKey || e.metaKey);
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    if (isOnControl(e) || e.ctrlKey || e.metaKey) return;
    void playFromImage(playlistImage.image_id);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || isOnControl(e)) return;
    e.preventDefault();
    void playFromImage(playlistImage.image_id);
  };

  const reOrderDebounced = useDebounceCallback(() => {
    reorderSortingCriteria();
  }, 200);

  // Sync local time from store when the store value changes (e.g. after reorder)
  useEffect(() => {
    if (playlistImage.time != null && type === "time_of_day") {
      setLocalTime(formatTime(playlistImage.time));
      setIsInvalid(false);
    }
  }, [type, playlistImage.time]);

  const commitTime = useCallback(() => {
    if (!localTime) return;
    const [hours, minutes] = localTime.split(":");
    const newTimeSum = Number(hours) * 60 + Number(minutes);
    if (playlistImagesTimeSet.has(newTimeSum) && newTimeSum !== playlistImage.time) {
      setIsInvalid(true);
    } else {
      setIsInvalid(false);
      if (newTimeSum !== playlistImage.time) {
        updateImageTime(playlistImage.image_id, playlistImage.time ?? undefined, newTimeSum);
        reOrderDebounced();
      }
    }
  }, [
    localTime,
    playlistImagesTimeSet,
    playlistImage.time,
    playlistImage.image_id,
    updateImageTime,
    reOrderDebounced,
  ]);

  const hasCaption = type === "time_of_day" || type === "day_of_week";

  const stripWidths = miniPlaylistStripTileWidths(viewportCompact);
  const cardClass = cn(
    "mx-1 mb-2 shrink-0 relative group neo-mini-card rounded-[var(--wp-radius-md)] shadow-xl transition-shadow duration-300 ease-out motion-reduce:transition-none",
    stripWidths,
    isCurrentTrack && "z-[2] shadow-[0_14px_28px_-6px_rgba(0,0,0,0.28)]",
    isOnScreen && "neo-mini-card--current outline-2 -outline-offset-2 outline-primary",
  );

  const imgClass = cn(
    "w-full aspect-[3/2] object-cover cursor-default transition-all active:scale-105 active:opacity-45",
    hasCaption ? "rounded-t-[var(--wp-radius-md)]" : "rounded-[var(--wp-radius-md)]",
  );

  const removeButton = (
    <button
      type="button"
      onClick={onRemove}
      className="neo-remove-btn absolute right-0 top-0 z-10 cursor-default rounded-[var(--wp-radius-sm)] opacity-0 transition-all hover:bg-error hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-100"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        className="h-5 w-5 stroke-error-content"
        fill="none"
        viewBox="0 0 24 24"
      >
        <title>Remove</title>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
          d="M6 18L18 6M6 6l12 12"
        />
      </svg>
    </button>
  );

  const captionPad = viewportCompact ? "px-1 py-1" : "px-1.5 py-1.5";
  const captionClass = `${captionPad} flex flex-col items-center gap-0.5 bg-base-200/60 rounded-b-[var(--wp-radius-md)]`;

  const liftPx = viewportCompact ? 8 : 12;

  return (
    <m.div
      layout="position"
      layoutDependency={layoutKey}
      data-strip-slot={playlistImage.image_id}
      style={{ order }}
      initial={reduceMotion ? false : { opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.8, width: 0, overflowX: "clip" }}
      transition={reduceMotion ? { duration: 0 } : STRIP_TRANSITION}
      ref={dragRef}
      className={cn("shrink-0", isLifted && "invisible absolute **:transition-none!")}
      aria-label={imageName}
      onKeyDown={handleKeyDown}
    >
      {/* Y-lift here (not CSS translate): layout + dnd-kit also use transform on the outer node; Framer animates y reliably on a child. */}
      <m.div
        animate={{ y: isCurrentTrack ? -liftPx : 0 }}
        transition={{
          y: {
            duration: reduceMotion ? 0 : 0.28,
            ease: [0.22, 1, 0.36, 1],
          },
        }}
      >
        <Card
          elevation={0}
          className={cardClass}
          onClick={handleClick}
          onDoubleClick={handleDoubleClick}
          onContextMenu={handleContextMenu}
          aria-selected={isSelected}
          aria-current={isCurrentTrack ? "true" : undefined}
          data-active-playlist-item={isCurrentTrack ? "true" : undefined}
          data-playlist-image-id={playlistImage.image_id}
          title={isOnScreen ? "Current wallpaper" : undefined}
        >
          {removeButton}
          <div
            className={cn(
              "relative overflow-hidden",
              hasCaption ? "rounded-t-[var(--wp-radius-md)]" : "rounded-[var(--wp-radius-md)]",
            )}
          >
            {imageSrc ? (
              <img
                src={imageSrc}
                alt={imageName}
                className={imgClass}
                ref={imageRef}
                loading="lazy"
                draggable={false}
              />
            ) : (
              <div
                className={`${imgClass} bg-base-300 flex items-center justify-center text-2xs font-semibold uppercase text-faint`}
                aria-hidden
              >
                {imageInfo?.media_type === "web"
                  ? "web"
                  : imageInfo?.media_type === "video"
                    ? "video"
                    : "—"}
              </div>
            )}
            <div
              data-selected={isSelected}
              className="pointer-events-none absolute inset-0 bg-primary opacity-0 transition-opacity data-[selected=true]:opacity-45"
              aria-hidden
            />
            <p className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-base-content/75 px-2 py-1 text-xs font-medium text-base-100 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
              {imageName}
            </p>
          </div>

          {/* Polaroid-style caption below the image */}
          {type === "time_of_day" && (
            <div className={captionClass}>
              <input
                type="time"
                value={localTime}
                className="input input-xs w-full text-center invalid:bg-error focus:outline-hidden"
                onChange={(e) => setLocalTime(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.currentTarget.blur();
                  }
                }}
                onBlur={commitTime}
              />
              {isInvalid && (
                <span className="text-2xs font-semibold italic text-error leading-tight">
                  Duplicate time
                </span>
              )}
            </div>
          )}
          {type === "day_of_week" && (
            <div className={captionClass}>
              <span className="w-full truncate text-center text-2xs font-bold uppercase tracking-wide text-base-content">
                {text}
              </span>
            </div>
          )}
        </Card>
      </m.div>
    </m.div>
  );
}

export default MiniPlaylistCard;

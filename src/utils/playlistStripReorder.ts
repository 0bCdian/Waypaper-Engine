import type { PlaylistImage } from "../../electron/daemon-go-types";

/**
 * Chronological order for time_of_day rows. Matches daemon scheduling after buildTimeSlots.
 * Rows with null time sort last (should not happen for persisted time_of_day playlists).
 */
export function sortTimeOfDayPlaylistImages(images: readonly PlaylistImage[]): PlaylistImage[] {
  return images.toSorted((a, b) => {
    if (a.time == null && b.time == null) return 0;
    if (a.time == null) return 1;
    if (b.time == null) return -1;
    return a.time - b.time;
  });
}

export function movePlaylistImages(
  images: readonly PlaylistImage[],
  movedIds: ReadonlySet<number>,
  insertAt: number,
  areTimesSlotBound: boolean,
): PlaylistImage[] {
  const moved = images.filter((img) => movedIds.has(img.image_id));
  const next = images.filter((img) => !movedIds.has(img.image_id));
  next.splice(insertAt, 0, ...moved);
  return areTimesSlotBound
    ? next.map((img, slot) => ({ ...img, time: images[slot]?.time ?? null }))
    : next;
}

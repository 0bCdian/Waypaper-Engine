import type { rendererPlaylist } from "../types/rendererTypes";

const STORAGE_KEY = "waypaper-unsaved-playlists";

type UnsavedPlaylists = Record<string, rendererPlaylist>;

export function combinationKey(monitors: string[]): string | null {
  return monitors.length > 0 ? JSON.stringify(monitors.toSorted()) : null;
}

export function readUnsavedPlaylists(): UnsavedPlaylists {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as UnsavedPlaylists;
}

function write(unsaved: UnsavedPlaylists) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(unsaved));
}

export function storeUnsavedPlaylist(key: string, playlist: rendererPlaylist | null) {
  const unsaved = readUnsavedPlaylists();
  if (playlist) unsaved[key] = playlist;
  else delete unsaved[key];
  write(unsaved);
}

/** Rewrites every stored playlist; returning null forgets it. */
export function updateUnsavedPlaylists(
  update: (monitors: string[], playlist: rendererPlaylist) => rendererPlaylist | null,
) {
  const entries = Object.entries(readUnsavedPlaylists()).flatMap(([key, playlist]) => {
    const next = update(JSON.parse(key) as string[], playlist);
    return next ? [[key, next] as const] : [];
  });
  write(Object.fromEntries(entries));
}

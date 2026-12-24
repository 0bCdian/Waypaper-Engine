const GENERAL_BACKEND_SEARCH_KEYS = new Set(["_nav", "type", "selection_mode"]);

/** Maps a settings search row key (`{backend}.{field}`) to the inner Backend settings tab id. */
export function inferBackendSettingsSubTabFromSearchKey(key: string): "general" | string {
  const dot = key.indexOf(".");
  return GENERAL_BACKEND_SEARCH_KEYS.has(key) || dot === -1 ? "general" : key.slice(0, dot);
}

import type { ConfigSection } from "@/types/unifiedConfig";
import {
  BACKEND_FIELD_GROUPS,
  BEHAVIOR_FIELDS,
  DAEMON_FIELD_GROUPS,
  type SettingField,
} from "./settingsFields";

export const SETTINGS_SECTION_ORDER: ConfigSection[] = [
  "app",
  "daemon",
  "backend",
  "monitors",
  "wallhaven",
];

export interface SettingsSearchEntry {
  section: ConfigSection;
  key: string;
  label: string;
  description: string;
  category: string;
}

function normalizeTokens(raw: string): string[] {
  return raw.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

function entryHaystack(e: SettingsSearchEntry): string {
  return `${e.label} ${e.description} ${e.key} ${e.category}`.toLowerCase();
}

/** Row matches when every whitespace token appears somewhere in label/description/key/category. */
export function entryMatchesSettingsSearchQuery(
  entry: SettingsSearchEntry,
  rawQuery: string,
): boolean {
  const tokens = normalizeTokens(rawQuery);
  if (tokens.length === 0) return false;
  const hay = entryHaystack(entry);
  return tokens.every((t) => hay.includes(t));
}

/**
 * Sections where each query token hits at least one indexed row in that section
 * (token may hit different rows).
 */
export function sectionsMatchingSettingsSearchQuery(rawQuery: string): ConfigSection[] {
  const tokens = normalizeTokens(rawQuery);
  if (tokens.length === 0) return [];

  const bySection = new Map<ConfigSection, SettingsSearchEntry[]>();
  for (const e of SETTINGS_SEARCH_ENTRIES) {
    const list = bySection.get(e.section) ?? [];
    list.push(e);
    bySection.set(e.section, list);
  }

  const out: ConfigSection[] = [];
  for (const section of SETTINGS_SECTION_ORDER) {
    const rows = bySection.get(section);
    if (!rows) continue;
    const haystacks = rows.map(entryHaystack);
    const ok = tokens.every((t) => haystacks.some((h) => h.includes(t)));
    if (ok) out.push(section);
  }
  return out;
}

/** Filtered list for the settings search dropdown (same token semantics as the store). */
export function filterSettingsSearchEntries(rawQuery: string): SettingsSearchEntry[] {
  if (!rawQuery.trim()) return [];
  return SETTINGS_SEARCH_ENTRIES.filter((e) => entryMatchesSettingsSearchQuery(e, rawQuery));
}

function entriesFromFields(
  section: ConfigSection,
  category: string,
  fields: SettingField[],
): SettingsSearchEntry[] {
  return fields.map(({ key, label, description }) => ({
    section,
    key,
    label,
    description,
    category,
  }));
}

const SETTINGS_SEARCH_ENTRIES: readonly SettingsSearchEntry[] = [
  {
    section: "app",
    key: "_nav",
    label: "General",
    description: "",
    category: "General",
  },
  {
    section: "daemon",
    key: "_nav",
    label: "Daemon",
    description: "",
    category: "Daemon",
  },
  {
    section: "backend",
    key: "_nav",
    label: "Backend settings",
    description: "",
    category: "Backend",
  },
  {
    section: "app",
    key: "theme",
    label: "Application Theme",
    description: "Application theme and colors",
    category: "Appearance",
  },
  {
    section: "app",
    key: "font_preset",
    label: "Typography",
    description: "Font preset, custom body, display and monospace fonts",
    category: "Appearance",
  },
  {
    section: "app",
    key: "ui_scale",
    label: "UI Scale",
    description: "Interface size: compact, default, comfortable, large",
    category: "Appearance",
  },
  {
    section: "app",
    key: "design_mode",
    label: "Neobrutalist Mode",
    description: "Design system, borders, shadows, corner radius, polaroid cards",
    category: "Appearance",
  },
  ...entriesFromFields("app", "Behavior", BEHAVIOR_FIELDS),
  {
    section: "app",
    key: "skip_url_import_warning",
    label: "Skip URL Import Warning",
    description: "Images dragged from the browser are imported without a safety prompt",
    category: "Import",
  },
  {
    section: "app",
    key: "restore_defaults",
    label: "Reset all daemon settings",
    description: "Restore all defaults",
    category: "General",
  },
  ...DAEMON_FIELD_GROUPS.flatMap((g) => entriesFromFields("daemon", g.title, g.fields)),
  {
    section: "backend",
    key: "type",
    label: "Backend Type",
    description: "Startup wallpaper backend",
    category: "Backend",
  },
  {
    section: "backend",
    key: "selection_mode",
    label: "Selection Mode",
    description: "Fixed (one backend) or Auto (priority lists per media type)",
    category: "Backend",
  },
  ...Object.entries(BACKEND_FIELD_GROUPS).flatMap(([backend, groups]) =>
    groups.flatMap((g) => entriesFromFields("backend", backend, g.fields)),
  ),
  {
    section: "backend",
    key: "wal-qt.env",
    label: "Process environment",
    description: "Environment variables exported to wal-qt",
    category: "wal-qt",
  },
  {
    section: "wallhaven",
    key: "enabled",
    label: "Enable Wallhaven",
    description: "Wallhaven browsing and API integration",
    category: "Wallhaven",
  },
  {
    section: "wallhaven",
    key: "api_key",
    label: "API Key",
    description: "API key for wallhaven.cc",
    category: "Wallhaven",
  },
  {
    section: "wallhaven",
    key: "blur_nsfw_thumbnails",
    label: "Blur NSFW thumbnails",
    description: "Blur NSFW card thumbnails by default",
    category: "Wallhaven",
  },
];

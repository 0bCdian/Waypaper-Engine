import type React from "react";
import { useState, useEffect, useRef, useCallback, Fragment, useMemo } from "react";
import { cn } from "@/utils/cn";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShallow } from "zustand/react/shallow";
import { SettingRow, SettingSectionHeader } from "../SettingRow";
import { SettingFieldRow } from "../SettingFieldRow";
import type { ConfigSection, UnifiedConfig } from "@/types/unifiedConfig";
import type { ContentKind } from "../../../../electron/daemon-go-types";
import { BACKEND_FIELD_GROUPS, type SettingField } from "@/utils/settingsFields";
import {
  readPersistedBackendSettingsPanel,
  writePersistedBackendSettingsPanel,
} from "@/utils/settingsNavStorage";
import { daemonClient } from "@/client";
import { confirmDialog } from "@/components/ui/ConfirmDialog";

// Environment variables the daemon owns — rejected by the wal-qt backend's
// ValidateConfig. Mirrored here so the editor can warn before the save fails.
const PROTECTED_ENV_KEYS = new Set([
  "WAYLAND_DISPLAY",
  "XDG_RUNTIME_DIR",
  "DISPLAY",
  "PATH",
  "HOME",
  "LD_PRELOAD",
  "LD_LIBRARY_PATH",
]);

interface EnvRow {
  key: string;
  value: string;
}

function parseEnvRows(raw: unknown): EnvRow[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e): e is string => typeof e === "string")
    .map((e) => {
      const i = e.indexOf("=");
      return i === -1 ? { key: e, value: "" } : { key: e.slice(0, i), value: e.slice(i + 1) };
    });
}

function envRowsToList(rows: EnvRow[]): string[] {
  return rows
    .map((r) => ({ key: r.key.trim(), value: r.value }))
    .filter((r) => r.key !== "")
    .map((r) => `${r.key}=${r.value}`);
}

/**
 * Key/value editor for wal-qt's process environment (backend.wal-qt.env).
 * Commits the full list on blur / add / remove; the daemon stores it as a
 * "KEY=VALUE" string list and merges it into the wal-qt process at spawn.
 */
function WalQtEnvEditor({
  rawEnv,
  error,
  onCommit,
}: {
  rawEnv: unknown;
  error: string | undefined;
  onCommit: (env: string[]) => void;
}) {
  const [rows, setRows] = useState<EnvRow[]>(() => parseEnvRows(rawEnv));

  const incomingKey = JSON.stringify(
    Array.isArray(rawEnv) ? rawEnv.filter((e): e is string => typeof e === "string") : [],
  );
  const lastIncomingRef = useRef(incomingKey);
  if (incomingKey !== lastIncomingRef.current) {
    lastIncomingRef.current = incomingKey;
    if (incomingKey !== JSON.stringify(envRowsToList(rows))) {
      setRows(parseEnvRows(rawEnv));
    }
  }

  const commit = (next: EnvRow[]) => onCommit(envRowsToList(next));

  const updateRow = (i: number, patch: Partial<EnvRow>) => {
    setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  };
  const removeRow = (i: number) => {
    const next = rows.filter((_, idx) => idx !== i);
    setRows(next);
    commit(next);
  };

  return (
    <div className="space-y-2">
      {rows.map((row, i) => {
        const protectedKey = PROTECTED_ENV_KEYS.has(row.key.trim().toUpperCase());
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional and reorderable only by add/remove
          <div key={i} className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                className={cn(
                  "input input-bordered input-sm w-40 font-mono",
                  protectedKey && "input-error",
                )}
                value={row.key}
                placeholder="QTWEBENGINE_CHROMIUM_FLAGS"
                onChange={(e) => updateRow(i, { key: e.target.value })}
                onBlur={() => commit(rows)}
              />
              <span className="text-faint">=</span>
              <input
                type="text"
                className="input input-bordered input-sm flex-1 font-mono"
                value={row.value}
                placeholder="--disable-gpu"
                onChange={(e) => updateRow(i, { value: e.target.value })}
                onBlur={() => commit(rows)}
              />
              <button
                type="button"
                className="btn btn-ghost btn-sm btn-square text-error"
                onClick={() => removeRow(i)}
                aria-label={`Remove ${row.key || "variable"}`}
              >
                ✕
              </button>
            </div>
            {protectedKey && (
              <span className="text-xs text-error pl-1">
                {row.key.trim()} is managed by waypaper and cannot be overridden.
              </span>
            )}
          </div>
        );
      })}
      <button
        type="button"
        className="btn btn-outline btn-sm"
        onClick={() => setRows((rs) => [...rs, { key: "", value: "" }])}
      >
        + Add variable
      </button>
      {error && <p className="text-xs text-error">{error}</p>}
    </div>
  );
}

function getBackendSubconfig(
  config: UnifiedConfig | null,
  backendId: string,
): Record<string, unknown> | undefined {
  if (!config?.backend) return undefined;
  const b = config.backend as unknown as Record<string, unknown>;
  if (backendId === "wal-qt") {
    const w = b["wal-qt"];
    return w && typeof w === "object" ? (w as Record<string, unknown>) : undefined;
  }
  const sub = b[backendId];
  return sub && typeof sub === "object" && !Array.isArray(sub)
    ? (sub as Record<string, unknown>)
    : undefined;
}

function patchKeyForField(field: SettingField, backendId: string): string {
  const prefix = `${backendId}.`;
  return field.key.startsWith(prefix) ? field.key.slice(prefix.length) : field.key;
}

interface AvailableBackend {
  name: string;
  available: boolean;
  contentKinds: ContentKind[];
}

const MEDIA_CATEGORIES = ["image", "video", "web"] as const;
type MediaCategory = (typeof MEDIA_CATEGORIES)[number];

const CATEGORY_LABELS: Record<MediaCategory, string> = {
  image: "Image / GIF",
  video: "Video",
  web: "Web",
};

const CATEGORY_KINDS: Record<MediaCategory, ContentKind> = {
  image: "static_image",
  video: "video",
  web: "web_wallpaper",
};

function PriorityList({
  category,
  items,
  available,
  onChange,
}: {
  category: MediaCategory;
  items: string[];
  available: AvailableBackend[];
  onChange: (newOrder: string[]) => void;
}) {
  const eligible = available.filter((b) => b.contentKinds.includes(CATEGORY_KINDS[category]));
  const eligibleNames = new Set(eligible.map((b) => b.name));

  const itemsSet = new Set(items);
  const normalized = [
    ...items.filter((name) => eligibleNames.has(name)),
    ...eligible.flatMap((b) => (itemsSet.has(b.name) ? [] : [b.name])),
  ];

  const move = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    const moved = normalized[idx];
    const displaced = normalized[target];
    if (moved === undefined || displaced === undefined) return;
    const next = [...normalized];
    next[idx] = displaced;
    next[target] = moved;
    onChange(next);
  };

  return (
    <div className="space-y-1">
      <div className="text-xs font-medium text-muted">{CATEGORY_LABELS[category]}</div>
      <div className="flex flex-col gap-0.5">
        {normalized.map((name, i) => {
          const isAvailable = eligible.find((b) => b.name === name)?.available ?? false;
          return (
            <div
              key={name}
              className="flex items-center gap-1.5 rounded px-2 py-1 bg-base-200/60 text-sm"
            >
              <span className="tabular-nums text-xs text-faint w-4 text-right">{i + 1}</span>
              <span className={cn("flex-1 truncate", !isAvailable && "text-faint line-through")}>
                {name}
                {!isAvailable && " (unavailable)"}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-xs px-1"
                disabled={i === 0}
                onClick={() => move(i, -1)}
                aria-label={`Move ${name} up`}
              >
                ▲
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-xs px-1"
                disabled={i === normalized.length - 1}
                onClick={() => move(i, 1)}
                aria-label={`Move ${name} down`}
              >
                ▼
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export const BackendSettingsSection: React.FC = () => {
  const {
    config,
    saveConfigSection,
    saveBackendPatch,
    errors,
    pendingBackendSettingsTab,
    clearPendingBackendSettingsTab,
    resetBackendSettingsToDaemonDefaults,
  } = useSettingsStore(
    useShallow((s) => ({
      config: s.config,
      saveConfigSection: s.saveConfigSection,
      saveBackendPatch: s.saveBackendPatch,
      errors: s.errors,
      pendingBackendSettingsTab: s.pendingBackendSettingsTab,
      clearPendingBackendSettingsTab: s.clearPendingBackendSettingsTab,
      resetBackendSettingsToDaemonDefaults: s.resetBackendSettingsToDaemonDefaults,
    })),
  );
  const section: ConfigSection = "backend";

  const [availableBackends, setAvailableBackends] = useState<AvailableBackend[]>([]);
  const [activeSettingsTab, setActiveSettingsTab] = useState<"general" | string>(
    () => readPersistedBackendSettingsPanel() ?? "general",
  );

  const selectBackendPanel = useCallback((tab: string) => {
    setActiveSettingsTab(tab);
    writePersistedBackendSettingsPanel(tab);
  }, []);

  useEffect(() => {
    if (pendingBackendSettingsTab === null) return;
    selectBackendPanel(pendingBackendSettingsTab);
    clearPendingBackendSettingsTab();
  }, [pendingBackendSettingsTab, selectBackendPanel, clearPendingBackendSettingsTab]);

  useEffect(() => {
    daemonClient
      .getBackends()
      .then((backends) => {
        const mapped = backends.map((b) => ({
          name: b.name,
          available: b.available,
          contentKinds: b.capabilities.content_kinds,
        }));
        setAvailableBackends(mapped);
        setActiveSettingsTab((tab) => {
          if (tab === "general") return tab;
          if (mapped.some((b) => b.name === tab)) return tab;
          writePersistedBackendSettingsPanel("general");
          return "general";
        });
      })
      .catch(() => {});
  }, []);

  const sortedBackends = useMemo(
    () => availableBackends.toSorted((a, b) => a.name.localeCompare(b.name)),
    [availableBackends],
  );

  const fieldError = (key: string) =>
    errors.find((e) => e.section === section && e.key === key)?.message;

  const backendFieldError = (backendId: string, field: SettingField) => {
    const pk = patchKeyForField(field, backendId);
    return errors.find((e) => e.section === section && e.key === `${backendId}:${pk}`)?.message;
  };

  const handleTopLevelChange = async (key: string, value: unknown) => {
    await saveConfigSection(section, { [key]: value });
  };

  const renderBackendField = (field: SettingField, backendId: string) => {
    const pk = patchKeyForField(field, backendId);
    const sub = getBackendSubconfig(config, backendId);
    // wal-qt stores milliseconds; the field is in seconds.
    const inSeconds = backendId === "wal-qt" && pk === "duration_ms";

    return (
      <SettingFieldRow
        key={field.key}
        field={field}
        value={inSeconds ? Number(sub?.[pk] ?? 0) / 1000 : sub?.[pk]}
        error={backendFieldError(backendId, field)}
        onCommit={(value) =>
          void saveBackendPatch(backendId, {
            [pk]: inSeconds ? Math.round(Number(value) * 1000) : value,
          })
        }
        textWidth="@md:w-48"
      />
    );
  };

  const backendType = config?.backend?.type;
  const selectionMode = config?.backend?.selection_mode ?? "fixed";
  const autoPriorities = config?.backend?.auto_priorities ?? { image: [], video: [], web: [] };

  const handlePriorityChange = (category: MediaCategory, newOrder: string[]) => {
    void handleTopLevelChange("auto_priorities", {
      ...autoPriorities,
      [category]: newOrder,
    });
  };

  const activeBackendMeta = sortedBackends.find((b) => b.name === activeSettingsTab);
  const backendGroups = BACKEND_FIELD_GROUPS[activeSettingsTab] ?? [];

  return (
    <div className="space-y-0">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-base-content mb-1">Backend</h2>
      </div>

      <div className="mb-4 flex flex-col gap-2">
        <label className="form-control w-full max-w-xs @xl:hidden">
          <span className="label-text text-xs text-muted">Panel</span>
          <select
            className="select select-bordered select-sm w-full"
            value={activeSettingsTab}
            onChange={(e) => selectBackendPanel(e.target.value)}
          >
            <option value="general">General</option>
            {sortedBackends.map((b) => (
              <option key={b.name} value={b.name}>
                {b.name}
                {!b.available ? " (not installed)" : ""}
              </option>
            ))}
          </select>
        </label>
        <div
          role="tablist"
          className="tabs tabs-box w-full overflow-x-auto hidden @xl:flex flex-nowrap"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSettingsTab === "general"}
            className={cn("tab", activeSettingsTab === "general" && "tab-active")}
            onClick={() => selectBackendPanel("general")}
          >
            General
          </button>
          {sortedBackends.map((b) => (
            <button
              type="button"
              key={b.name}
              role="tab"
              aria-selected={activeSettingsTab === b.name}
              className={cn("tab whitespace-nowrap", activeSettingsTab === b.name && "tab-active")}
              onClick={() => selectBackendPanel(b.name)}
            >
              {b.name}
              {!b.available && (
                <span className="badge badge-warning badge-xs ml-1 align-middle">off</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {activeSettingsTab === "general" && (
        <>
          <SettingSectionHeader title="General" />

          <SettingRow
            settingKey="selection_mode"
            label="Selection Mode"
            description="Fixed uses one backend for everything. Auto picks the best backend per media type using priority lists below."
          >
            <div className="flex gap-2">
              <button
                type="button"
                className={cn(
                  "btn btn-sm",
                  selectionMode === "fixed" ? "btn-primary" : "btn-ghost",
                )}
                onClick={() => void handleTopLevelChange("selection_mode", "fixed")}
              >
                Fixed
              </button>
              <button
                type="button"
                className={cn("btn btn-sm", selectionMode === "auto" ? "btn-primary" : "btn-ghost")}
                onClick={() => void handleTopLevelChange("selection_mode", "auto")}
              >
                Auto
              </button>
            </div>
          </SettingRow>

          <SettingRow
            settingKey="type"
            label={selectionMode === "auto" ? "Startup Backend" : "Backend Type"}
            description={
              selectionMode === "auto"
                ? "Backend activated on startup. Auto mode will switch away as needed per media type."
                : "Wallpaper backend to use for setting wallpapers"
            }
            error={fieldError("type")}
          >
            {backendType != null ? (
              <select
                className={cn(
                  "select select-bordered select-sm w-44",
                  fieldError("type") && "select-error",
                )}
                value={backendType as string}
                onChange={(e) => void handleTopLevelChange("type", e.target.value)}
              >
                {availableBackends.length > 0 ? (
                  availableBackends.map((b) => (
                    <option key={b.name} value={b.name} disabled={!b.available}>
                      {b.name}
                      {!b.available ? " (not installed)" : ""}
                    </option>
                  ))
                ) : (
                  <option value={backendType as string}>{backendType as string}</option>
                )}
              </select>
            ) : (
              <span className="text-xs text-faint">Loading…</span>
            )}
          </SettingRow>

          {selectionMode === "auto" && (
            <>
              <SettingSectionHeader title="Auto Backend Priorities" />
              <SettingRow
                label="Priority Lists"
                description="Reorder backends per media type. Higher priority backends are tried first."
                stacked
              >
                <div className="grid grid-cols-1 @md:grid-cols-3 gap-4 mt-2">
                  {MEDIA_CATEGORIES.map((cat) => (
                    <PriorityList
                      key={cat}
                      category={cat}
                      items={autoPriorities[cat] ?? []}
                      available={availableBackends}
                      onChange={(newOrder) => handlePriorityChange(cat, newOrder)}
                    />
                  ))}
                </div>
              </SettingRow>
            </>
          )}
        </>
      )}

      {activeSettingsTab !== "general" && (
        <>
          {activeBackendMeta && !activeBackendMeta.available && (
            <div className="alert alert-warning text-sm mb-4">
              This backend is not installed or unavailable on this system. You can still edit saved
              options.
            </div>
          )}
          {backendGroups.length === 0 ? (
            <p className="text-sm text-muted">
              No settings are defined for “{activeSettingsTab}” in the UI yet.
            </p>
          ) : (
            backendGroups.map((g) => (
              <Fragment key={g.title}>
                <SettingSectionHeader title={g.title} />
                {g.fields.map((f) => renderBackendField(f, activeSettingsTab))}
              </Fragment>
            ))
          )}
          {activeSettingsTab === "wal-qt" && (
            <>
              <SettingSectionHeader title="Environment variables" />
              <SettingRow
                settingKey="wal-qt.env"
                label="Process environment"
                description="Extra variables exported to the wal-qt process at its next start. The daemon rejects variables it manages itself (WAYLAND_DISPLAY, PATH, …)."
                stacked
              >
                <WalQtEnvEditor
                  rawEnv={getBackendSubconfig(config, "wal-qt")?.env}
                  error={
                    errors.find((e) => e.section === section && e.key === "wal-qt:env")?.message
                  }
                  onCommit={(env) => void saveBackendPatch("wal-qt", { env })}
                />
              </SettingRow>
            </>
          )}
          <SettingSectionHeader title="Restore defaults" />
          <SettingRow
            label={`Reset “${activeSettingsTab}” only`}
            description={`Restores the saved options for this setter back to built-in defaults. App, daemon, monitors, Wallhaven, backend selection, and other backends are not changed.`}
            stacked
          >
            <button
              type="button"
              className="btn btn-sm btn-warning"
              onClick={async () => {
                const tab = activeSettingsTab;
                const confirmed = await confirmDialog({
                  title: "Restore defaults",
                  message: `Restore default settings for “${tab}” only? Everything else stays as-is.`,
                  confirmLabel: `Restore ${tab}`,
                  danger: true,
                });
                if (!confirmed) return;
                void resetBackendSettingsToDaemonDefaults(tab);
              }}
            >
              Restore {activeSettingsTab} defaults
            </button>
          </SettingRow>
        </>
      )}
    </div>
  );
};

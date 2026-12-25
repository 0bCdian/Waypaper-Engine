import { useCallback, useMemo, useRef, useState } from "react";
import type {
  Image as DaemonImage,
  WalQtConfig,
  WebCapabilities,
  WebWallpaperConfigProp,
} from "../../../electron/daemon-go-types";
import type { UnifiedConfig } from "@/types/unifiedConfig";
import { useSettingsStore } from "@/stores/settingsStore";
import { daemonClient } from "@/client/index";
import { useToastStore } from "../../stores/toastStore";
import { colorPickerValue } from "../../utils/hexColor";

function walQtFromUnified(config: UnifiedConfig | null): WalQtConfig | null {
  if (!config?.backend || config.backend.type !== "wal-qt") return null;
  const b = config.backend as unknown as Record<string, unknown>;
  const w = b["wal-qt"];
  if (!w || typeof w !== "object") return null;
  return w as WalQtConfig;
}

/** Outbound HTML network needs global allow plus manifest `network`; other caps follow manifest only. */
function webCapabilityToggleAllowed(key: keyof WebCapabilities, wut: WalQtConfig | null): boolean {
  if (key !== "network") return true;
  if (wut == null) return true;
  return wut.allow_network_wallpapers === true;
}

type WebManifestUpdate = {
  wallpaper_config_overrides?: Record<string, unknown>;
  web_capabilities?: Partial<WebCapabilities>;
};

async function tryUpdateWebManifest(
  imageId: number,
  update: WebManifestUpdate,
): Promise<DaemonImage | null> {
  try {
    return await daemonClient.updateImage(imageId, update);
  } catch {
    return null;
  }
}

function normalizeWebCaps(c?: WebCapabilities | null): WebCapabilities {
  return {
    network: Boolean(c?.network),
    keyboard: Boolean(c?.keyboard),
    audio_reactive: Boolean(c?.audio_reactive),
    parallax_aware: Boolean(c?.parallax_aware),
    pointer_interactive: Boolean(c?.pointer_interactive),
  };
}

const WEB_CAP_KEYS: (keyof WebCapabilities)[] = [
  "network",
  "keyboard",
  "audio_reactive",
  "parallax_aware",
  "pointer_interactive",
];

const WEB_CAP_LABELS: Record<keyof WebCapabilities, string> = {
  network: "Network (fetch, WebSocket, …)",
  keyboard: "Keyboard input",
  audio_reactive: "Audio reactive",
  parallax_aware: "Parallax (tilt / workspace)",
  pointer_interactive: "Pointer interactive (hit-testing)",
};

export function WebWallpaperConfigForm({
  image,
  onUpdated,
}: {
  image: DaemonImage;
  onUpdated: (img: DaemonImage) => void;
}) {
  const addToast = useToastStore((s) => s.addToast);
  const unifiedConfig = useSettingsStore((s) => s.config);
  const wutCfg = useMemo(() => walQtFromUnified(unifiedConfig), [unifiedConfig]);
  const meta = image.web_meta;
  const schema = meta?.wallpaper_config;
  const keys = schema ? Object.keys(schema) : [];
  const hasSchema = keys.length > 0;

  const serverOverridesKey = useMemo(
    () => JSON.stringify(image.wallpaper_config_overrides ?? {}),
    [image.wallpaper_config_overrides],
  );

  const serverCapsKey = useMemo(
    () => JSON.stringify(normalizeWebCaps(meta?.capabilities)),
    [meta?.capabilities],
  );

  const [overrides, setOverrides] = useState<Record<string, unknown>>(() => ({
    ...image.wallpaper_config_overrides,
  }));
  const [caps, setCaps] = useState<WebCapabilities>(() => normalizeWebCaps(meta?.capabilities));
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState(false);

  const prevOverridesKeyRef = useRef(serverOverridesKey);
  const prevCapsKeyRef = useRef(serverCapsKey);

  if (serverOverridesKey !== prevOverridesKeyRef.current) {
    prevOverridesKeyRef.current = serverOverridesKey;
    setOverrides({ ...image.wallpaper_config_overrides });
    setSaveError(false);
  }
  if (serverCapsKey !== prevCapsKeyRef.current) {
    prevCapsKeyRef.current = serverCapsKey;
    setCaps(normalizeWebCaps(image.web_meta?.capabilities));
    setSaveError(false);
  }

  const dirtyOverrides = useMemo(
    () => JSON.stringify(overrides) !== serverOverridesKey,
    [overrides, serverOverridesKey],
  );

  const dirtyCaps = useMemo(() => JSON.stringify(caps) !== serverCapsKey, [caps, serverCapsKey]);

  const dirty = dirtyOverrides || dirtyCaps;

  const patchOverride = useCallback((key: string, value: unknown) => {
    setOverrides((o) => ({ ...o, [key]: value }));
  }, []);

  const patchCap = useCallback((key: keyof WebCapabilities, value: boolean) => {
    setCaps((c) => ({ ...c, [key]: value }));
  }, []);

  const saveWebManifest = async () => {
    if (!dirtyOverrides && !dirtyCaps) return;
    setBusy(true);
    setSaveError(false);
    const update: WebManifestUpdate = {};
    if (dirtyOverrides) update.wallpaper_config_overrides = overrides;
    if (dirtyCaps) update.web_capabilities = caps;
    const updated = await tryUpdateWebManifest(image.id, update);
    if (updated) {
      onUpdated(updated);
      addToast("Web wallpaper saved", "success");
    } else {
      setSaveError(true);
      addToast("Failed to save web wallpaper", "error");
    }
    setBusy(false);
  };

  const defaultOverrides = useMemo(() => {
    const d: Record<string, unknown> = {};
    if (!schema) return d;
    for (const k of Object.keys(schema)) {
      const prop = schema[k] as WebWallpaperConfigProp;
      d[k] = prop.default;
    }
    return d;
  }, [schema]);

  const resetOverridesToDefaults = () => {
    setOverrides({ ...defaultOverrides });
  };

  if (!meta) return null;

  return (
    <div className="space-y-3 border-t border-base-300 pt-3">
      <h4
        className="text-xs font-semibold uppercase tracking-wide"
        style={{ color: "var(--wp-text-muted)" }}
      >
        Web wallpaper
      </h4>
      <div className="space-y-2">
        <h5
          className="text-xs font-semibold uppercase tracking-wide"
          style={{ color: "var(--wp-text-muted)" }}
        >
          Capabilities
        </h5>
        {wutCfg && wutCfg.allow_network_wallpapers !== true && (
          <p className="text-xs" style={{ color: "var(--wp-text-muted)" }}>
            Turn on &quot;Allow network for HTML wallpapers&quot; in Backend → wal-qt to enable
            outbound fetch/XHR/WebSocket (manifest <code className="text-xs">network</code> must
            still be on).
          </p>
        )}
        <div className="flex flex-col gap-2">
          {WEB_CAP_KEYS.map((key) => {
            const policyAllows = webCapabilityToggleAllowed(key, wutCfg);
            const on = Boolean(caps[key]);
            const disabled = !policyAllows && !on;
            return (
              <label key={key} className="flex flex-col gap-0.5 text-xs">
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="toggle toggle-primary toggle-sm"
                    disabled={disabled}
                    checked={on}
                    onChange={(e) => patchCap(key, e.target.checked)}
                  />
                  <span>{WEB_CAP_LABELS[key]}</span>
                </span>
                {!policyAllows && key === "network" && (
                  <span className="pl-8 text-xs" style={{ color: "var(--wp-text-faint)" }}>
                    Enable global HTML network in Settings → Backend → wal-qt to turn this on.
                  </span>
                )}
              </label>
            );
          })}
        </div>
      </div>

      {hasSchema ? (
        <>
          <h5
            className="text-xs font-semibold uppercase tracking-wide pt-1"
            style={{ color: "var(--wp-text-muted)" }}
          >
            Wallpaper settings
          </h5>
          <div className="flex flex-col gap-3">
            {keys.map((key) => {
              const prop = schema![key] as WebWallpaperConfigProp;
              const raw = overrides[key];
              const val = raw !== undefined ? raw : prop.default;
              const label = prop.label ?? key;
              const t = (prop.type ?? "").toLowerCase();
              if (t === "bool" || t === "boolean") {
                return (
                  <label key={key} className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      className="toggle toggle-primary toggle-sm"
                      checked={Boolean(val)}
                      onChange={(e) => patchOverride(key, e.target.checked)}
                    />
                    <span>{label}</span>
                  </label>
                );
              }
              if (t === "number") {
                const n = typeof val === "number" ? val : Number(val);
                return (
                  <div key={key} className="space-y-1">
                    <label
                      className="text-xs font-semibold"
                      style={{ color: "var(--wp-text-muted)" }}
                    >
                      {label}
                    </label>
                    <input
                      type="number"
                      className="input input-bordered input-sm w-full"
                      min={prop.min}
                      max={prop.max}
                      step={prop.step}
                      value={Number.isFinite(n) ? n : ""}
                      onChange={(e) => {
                        const v = e.target.value;
                        patchOverride(key, v === "" ? prop.default : Number(v));
                      }}
                    />
                  </div>
                );
              }
              if (t === "color") {
                const sval = typeof val === "string" ? val : String(val ?? "");
                return (
                  <div key={key} className="space-y-1">
                    <label
                      className="text-xs font-semibold"
                      style={{ color: "var(--wp-text-muted)" }}
                    >
                      {label}
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="color"
                        aria-label={`${label} picker`}
                        className="h-9 w-14 cursor-pointer rounded border border-base-300 bg-base-100 p-0"
                        value={colorPickerValue(sval)}
                        onChange={(e) => patchOverride(key, e.target.value)}
                      />
                      <input
                        type="text"
                        className="input input-bordered input-sm min-w-[8rem] flex-1 font-mono text-xs"
                        value={sval}
                        onChange={(e) => patchOverride(key, e.target.value)}
                      />
                    </div>
                  </div>
                );
              }
              return (
                <div key={key} className="space-y-1">
                  <label
                    className="text-xs font-semibold"
                    style={{ color: "var(--wp-text-muted)" }}
                  >
                    {label}
                  </label>
                  <input
                    type="text"
                    className="input input-bordered input-sm w-full"
                    value={typeof val === "string" ? val : val != null ? String(val) : ""}
                    onChange={(e) => patchOverride(key, e.target.value)}
                  />
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <p className="text-xs" style={{ color: "var(--wp-text-faint)" }}>
          No <code className="text-xs">wallpaper_config</code> in this package; only capabilities
          can be edited here.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {hasSchema && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={resetOverridesToDefaults}>
            Reset settings to defaults
          </button>
        )}
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={busy || !dirty}
          onClick={() => void saveWebManifest()}
        >
          {busy ? "Saving…" : "Save"}
        </button>
        {saveError && <span className="text-xs text-error">Save failed: check toast</span>}
      </div>
    </div>
  );
}

import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/utils/cn";
import { useSettingsStore } from "@/stores/settingsStore";
import { useDesignSystemStore, type UiScale, UI_SCALE_VALUES } from "@/stores/designSystemStore";
import { useTheme } from "@/contexts/ThemeContext";
import { useShallow } from "zustand/react/shallow";
import { InlineThemeSelector } from "../InlineThemeSelector";
import { SettingRow, SettingSectionHeader } from "../SettingRow";
import { useSearchTarget } from "../useSearchTarget";
import { BEHAVIOR_FIELDS } from "@/utils/settingsFields";
import { confirmDialog } from "../../ConfirmDialog";
import type { ConfigSection, UnifiedConfig } from "@/shared/types/unifiedConfig";
import { normalizeFontPreset, type FontPreset } from "@/utils/appTypography";

interface AppSettingsSectionProps {
  className?: string;
}

export const AppSettingsSection: React.FC<AppSettingsSectionProps> = ({ className = "" }) => {
  const { config, saveConfigSection, errors, resetAllSettingsToDaemonDefaults, isLoading } =
    useSettingsStore(
      useShallow((s) => ({
        config: s.config,
        saveConfigSection: s.saveConfigSection,
        errors: s.errors,
        resetAllSettingsToDaemonDefaults: s.resetAllSettingsToDaemonDefaults,
        isLoading: s.isLoading,
      })),
    );
  const section: ConfigSection = "app";
  const { currentTheme, currentThemeMeta } = useTheme();
  const uiScale = useDesignSystemStore((s) => s.uiScale);
  const fontPreset = normalizeFontPreset(config?.app?.font_preset);

  const handleChange = async (key: string, value: unknown) => {
    await saveConfigSection(section, { [key]: value });
  };

  const fieldError = (key: string) =>
    errors.find((e) => e.section === section && e.key === key)?.message;

  return (
    <div className={cn("space-y-0", className)}>
      {/* ── Section title ──────────────────────────────── */}
      <h2 className="text-lg font-semibold text-base-content mb-1">General</h2>

      {/* ── Theme & Appearance ─────────────────────────── */}
      <SettingSectionHeader title="Theme & Appearance" />

      <CollapsibleSetting
        settingKey="theme"
        label="Application Theme"
        value={currentThemeMeta?.displayName ?? currentTheme}
      >
        <InlineThemeSelector onThemeChange={(themeName) => handleChange("theme", themeName)} />
      </CollapsibleSetting>

      <CollapsibleSetting
        settingKey="font_preset"
        label="Typography"
        value={FONT_PRESET_CHOICES.find((o) => o.value === fontPreset)?.title}
      >
        <TypographySection config={config} saveConfigSection={saveConfigSection} />
      </CollapsibleSetting>

      <CollapsibleSetting
        settingKey="ui_scale"
        label="UI Scale"
        value={UI_SCALE_OPTIONS.find((o) => o.value === uiScale)?.label}
      >
        <UiScaleSection />
      </CollapsibleSetting>

      {/* ── Design System ───────────────────────────────── */}
      <DesignSystemSection />

      {/* ── Behavior ────────────────────────────────────── */}
      <SettingSectionHeader title="Behavior" />

      {BEHAVIOR_FIELDS.map((f) => (
        <SettingRow
          key={f.key}
          settingKey={f.key}
          label={f.label}
          description={f.description}
          error={fieldError(f.key)}
        >
          <input
            type="checkbox"
            className="toggle toggle-primary"
            checked={Boolean(config?.app?.[f.key as keyof typeof config.app])}
            onChange={(e) => handleChange(f.key, e.target.checked)}
          />
        </SettingRow>
      ))}

      {/* ── Import ─────────────────────────────────────── */}
      <SettingSectionHeader title="Import" />
      <UrlImportWarningSetting />

      <SettingSectionHeader title="Restore defaults" />
      <SettingRow
        settingKey="restore_defaults"
        label="Reset all daemon settings"
        description="Includes app preferences, daemon paths/logging, monitors, Wallhaven integration, backend selection priorities, and every wallpaper backend’s options. Use this if something is badly misconfigured."
        stacked
      >
        <button
          type="button"
          className="btn btn-sm btn-warning"
          disabled={isLoading}
          onClick={async () => {
            const confirmed = await confirmDialog({
              title: "Restore all defaults",
              message:
                "Restore every setting to factory defaults? This affects the whole config file and cannot be undone automatically.",
              confirmLabel: "Restore all",
              danger: true,
            });
            if (!confirmed) return;
            void resetAllSettingsToDaemonDefaults();
          }}
        >
          {isLoading ? "Restoring…" : "Restore all defaults"}
        </button>
      </SettingRow>
    </div>
  );
};

const CollapsibleSetting: React.FC<{
  settingKey: string;
  label: string;
  value: string | undefined;
  children: React.ReactNode;
}> = ({ settingKey, label, value, children }) => {
  const [open, setOpen] = useState(false);
  const { ref, isTarget } = useSearchTarget(settingKey);
  if (isTarget && !open) setOpen(true);

  return (
    <>
      <div ref={ref}>
        <button
          type="button"
          aria-expanded={open}
          className="w-full flex items-center gap-3 py-4 border-b border-base-content/5 group"
          onClick={() => setOpen((v) => !v)}
        >
          <span className="text-sm font-medium text-base-content">{label}</span>
          <span className="ml-auto truncate text-sm text-muted">{value}</span>
          <svg
            className={cn("size-4 shrink-0 text-faint transition-transform", open && "rotate-180")}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      </div>
      {open && <div className="py-4 border-b border-base-content/5">{children}</div>}
    </>
  );
};

const FONT_PRESET_CHOICES: { value: FontPreset; title: string; fontFamily?: string }[] = [
  { value: "bundled", title: "Inter + Space Grotesk", fontFamily: '"Inter Variable", sans-serif' },
  { value: "google_sans", title: "Google Sans", fontFamily: '"Google Sans Flex", sans-serif' },
  { value: "system", title: "System", fontFamily: "system-ui, sans-serif" },
  { value: "custom", title: "Custom" },
];

const TypographySection: React.FC<{
  config: UnifiedConfig | null;
  saveConfigSection: (section: ConfigSection, data: Record<string, unknown>) => Promise<void>;
}> = ({ config, saveConfigSection }) => {
  const section: ConfigSection = "app";
  const preset = normalizeFontPreset(config?.app?.font_preset);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [customBody, setCustomBody] = useState(() => config?.app?.font_family_body ?? "");
  const [customDisplay, setCustomDisplay] = useState(() => config?.app?.font_family_display ?? "");
  const [customMono, setCustomMono] = useState(() => config?.app?.font_family_mono ?? "");

  const prevFontCfgRef = useRef({
    body: config?.app?.font_family_body ?? "",
    display: config?.app?.font_family_display ?? "",
    mono: config?.app?.font_family_mono ?? "",
  });
  const cfgBody = config?.app?.font_family_body ?? "";
  const cfgDisplay = config?.app?.font_family_display ?? "";
  const cfgMono = config?.app?.font_family_mono ?? "";
  if (
    prevFontCfgRef.current.body !== cfgBody ||
    prevFontCfgRef.current.display !== cfgDisplay ||
    prevFontCfgRef.current.mono !== cfgMono
  ) {
    prevFontCfgRef.current = { body: cfgBody, display: cfgDisplay, mono: cfgMono };
    setCustomBody(cfgBody);
    setCustomDisplay(cfgDisplay);
    setCustomMono(cfgMono);
  }

  const latestCustom = useRef({
    body: customBody,
    display: customDisplay,
    mono: customMono,
  });
  useEffect(() => {
    latestCustom.current = {
      body: customBody,
      display: customDisplay,
      mono: customMono,
    };
  });

  const scheduleCustomSave = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      const { body, display, mono } = latestCustom.current;
      void saveConfigSection(section, {
        font_preset: "custom",
        font_family_body: body,
        font_family_display: display,
        font_family_mono: mono,
      });
    }, 300);
  }, [saveConfigSection]);

  useEffect(
    () => () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    },
    [],
  );

  const setPreset = (value: FontPreset) => {
    void saveConfigSection(section, { font_preset: value });
  };

  return (
    <div className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="sr-only">Font preset</legend>
        {FONT_PRESET_CHOICES.map((opt) => (
          <label
            key={opt.value}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-[var(--wp-radius-md)] border-[length:var(--wp-border-w)] p-3 text-left transition-colors",
              preset === opt.value
                ? "border-primary bg-primary/5"
                : "border-base-content/10 hover:border-base-content/20",
            )}
          >
            <input
              type="radio"
              name="app-font-preset"
              aria-label={opt.title}
              className="radio radio-primary shrink-0"
              checked={preset === opt.value}
              onChange={() => setPreset(opt.value)}
            />
            <span
              className="text-sm font-medium text-base-content"
              style={{ fontFamily: opt.fontFamily }}
            >
              {opt.title}
            </span>
          </label>
        ))}
      </fieldset>

      {preset === "custom" && (
        <div className="space-y-3">
          <div>
            <label
              className="mb-1 block text-xs font-medium"
              style={{ color: "var(--wp-text-muted)" }}
              htmlFor="font-custom-body"
            >
              Body
            </label>
            <input
              id="font-custom-body"
              type="text"
              className="input input-bordered input-sm w-full font-mono text-xs"
              value={customBody}
              onChange={(e) => {
                setCustomBody(e.target.value);
                scheduleCustomSave();
              }}
              placeholder='"Fira Sans", sans-serif'
            />
          </div>
          <div>
            <label
              className="mb-1 block text-xs font-medium"
              style={{ color: "var(--wp-text-muted)" }}
              htmlFor="font-custom-display"
            >
              Display / headings
            </label>
            <input
              id="font-custom-display"
              type="text"
              className="input input-bordered input-sm w-full font-mono text-xs"
              value={customDisplay}
              onChange={(e) => {
                setCustomDisplay(e.target.value);
                scheduleCustomSave();
              }}
              placeholder='"Fraunces", serif'
            />
          </div>
          <div>
            <label
              className="mb-1 block text-xs font-medium"
              style={{ color: "var(--wp-text-muted)" }}
              htmlFor="font-custom-mono"
            >
              Monospace
            </label>
            <input
              id="font-custom-mono"
              type="text"
              className="input input-bordered input-sm w-full font-mono text-xs"
              value={customMono}
              onChange={(e) => {
                setCustomMono(e.target.value);
                scheduleCustomSave();
              }}
              placeholder='"IBM Plex Mono", monospace'
            />
          </div>
        </div>
      )}
    </div>
  );
};

/* ── UI Scale Settings ───────────────────────────────────────── */

const UI_SCALE_OPTIONS: { value: UiScale; label: string; description: string }[] = [
  { value: "compact", label: "Compact", description: `${UI_SCALE_VALUES.compact}×` },
  { value: "default", label: "Default", description: `${UI_SCALE_VALUES.default}×` },
  { value: "comfortable", label: "Comfortable", description: `${UI_SCALE_VALUES.comfortable}×` },
  { value: "large", label: "Large", description: `${UI_SCALE_VALUES.large}×` },
];

const UiScaleSection: React.FC = () => {
  const { uiScale, setUiScale } = useDesignSystemStore(
    useShallow((s) => ({
      uiScale: s.uiScale,
      setUiScale: s.setUiScale,
    })),
  );

  return (
    <div className="flex gap-2 flex-wrap">
      {UI_SCALE_OPTIONS.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => setUiScale(opt.value)}
          className={cn(
            "flex-1 min-w-[5rem] flex flex-col items-center gap-0.5 rounded-[var(--wp-radius-md)] border-[length:var(--wp-border-w)] py-2.5 px-3 text-center text-sm transition-colors",
            uiScale === opt.value
              ? "border-primary bg-primary/5 text-base-content"
              : "border-base-content/10 hover:border-base-content/20 text-base-content",
          )}
        >
          <span className="font-medium">{opt.label}</span>
          <span className="text-2xs" style={{ color: "var(--wp-text-faint)" }}>
            {opt.description}
          </span>
        </button>
      ))}
    </div>
  );
};

/* ── Design System Settings ──────────────────────────────────── */

const DesignSystemSection: React.FC = () => {
  const { designMode, neoConfig, setDesignMode, updateNeoConfig } = useDesignSystemStore(
    useShallow((s) => ({
      designMode: s.designMode,
      neoConfig: s.neoConfig,
      setDesignMode: s.setDesignMode,
      updateNeoConfig: s.updateNeoConfig,
    })),
  );

  const isNeo = designMode === "neobrutalist";

  return (
    <>
      <SettingSectionHeader title="Design System" />

      <SettingRow
        settingKey="design_mode"
        label="Neobrutalist Mode"
        description="Thick borders, hard shadows, bold typography on all UI elements"
      >
        <input
          type="checkbox"
          className="toggle toggle-primary"
          checked={isNeo}
          onChange={(e) => setDesignMode(e.target.checked ? "neobrutalist" : "default")}
        />
      </SettingRow>

      {isNeo && (
        <>
          <SettingRow
            label="Polaroid Image Cards"
            description="Display wallpaper thumbnails as polaroid-style frames"
          >
            <input
              type="checkbox"
              className="toggle toggle-secondary"
              checked={neoConfig.polaroidCards}
              onChange={(e) => updateNeoConfig({ polaroidCards: e.target.checked })}
            />
          </SettingRow>

          <SettingRow label="Shadow Offset" description="Hard shadow distance behind elements">
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={1}
                max={8}
                step={1}
                className="range range-primary range-sm w-full @md:w-28"
                value={neoConfig.shadowOffsetX}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  updateNeoConfig({ shadowOffsetX: v, shadowOffsetY: v });
                }}
              />
              <span className="text-xs w-8 text-right" style={{ color: "var(--wp-text-faint)" }}>
                {neoConfig.shadowOffsetX}px
              </span>
            </div>
          </SettingRow>

          <SettingRow label="Border Width" description="Thickness of element borders">
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={1}
                max={4}
                step={1}
                className="range range-primary range-sm w-full @md:w-28"
                value={neoConfig.borderWidth}
                onChange={(e) => updateNeoConfig({ borderWidth: Number(e.target.value) })}
              />
              <span className="text-xs w-8 text-right" style={{ color: "var(--wp-text-faint)" }}>
                {neoConfig.borderWidth}px
              </span>
            </div>
          </SettingRow>

          <SettingRow label="Corner Radius" description="0 for sharp corners, higher for rounded">
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={0}
                max={1}
                step={0.125}
                className="range range-primary range-sm w-full @md:w-28"
                value={neoConfig.cornerRadius}
                onChange={(e) =>
                  updateNeoConfig({
                    cornerRadius: Number(e.target.value),
                  })
                }
              />
              <span className="text-xs w-12 text-right" style={{ color: "var(--wp-text-faint)" }}>
                {neoConfig.cornerRadius}rem
              </span>
            </div>
          </SettingRow>
        </>
      )}
    </>
  );
};

/* ── URL Import Warning Setting (localStorage-backed) ─────────── */

const UrlImportWarningSetting: React.FC = () => {
  const [skip, setSkip] = useState(() => localStorage.getItem("skipUrlImportWarning") === "true");

  const toggle = useCallback((checked: boolean) => {
    setSkip(checked);
    if (checked) {
      localStorage.setItem("skipUrlImportWarning", "true");
    } else {
      localStorage.removeItem("skipUrlImportWarning");
    }
  }, []);

  return (
    <SettingRow
      settingKey="skip_url_import_warning"
      label="Skip URL Import Warning"
      description="When enabled, images dragged from the browser are imported without a safety prompt"
    >
      <input
        type="checkbox"
        className="toggle toggle-primary"
        checked={skip}
        onChange={(e) => toggle(e.target.checked)}
      />
    </SettingRow>
  );
};

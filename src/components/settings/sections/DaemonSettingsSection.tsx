import type React from "react";
import { Fragment, useState } from "react";
import { cn } from "@/utils/cn";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShallow } from "zustand/react/shallow";
import { DaemonStatusComponent } from "../DaemonStatusComponent";
import { SettingRow, SettingSectionHeader } from "../SettingRow";
import { DAEMON_FIELD_GROUPS, type SettingField } from "@/utils/settingsFields";
import type { ConfigSection } from "@/shared/types/unifiedConfig";

interface DaemonSettingsSectionProps {
  className?: string;
}

type DraftInputProps = Omit<React.ComponentProps<"input">, "value" | "onChange"> & {
  value: string | number;
  onCommit: (value: string) => void;
};

function DraftInput({ value, onCommit, ...props }: DraftInputProps) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = (input: HTMLInputElement) => {
    if (draft !== null && draft !== String(value) && input.validity.valid) onCommit(draft);
    setDraft(null);
  };

  return (
    <input
      {...props}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => commit(e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit(e.currentTarget);
        if (e.key === "Escape" && draft !== null) {
          e.preventDefault();
          setDraft(null);
        }
      }}
    />
  );
}

export const DaemonSettingsSection: React.FC<DaemonSettingsSectionProps> = ({ className = "" }) => {
  const { config, saveConfigSection, errors } = useSettingsStore(
    useShallow((s) => ({
      config: s.config,
      saveConfigSection: s.saveConfigSection,
      errors: s.errors,
    })),
  );
  const section: ConfigSection = "daemon";

  const handleChange = async (key: string, value: unknown) => {
    await saveConfigSection(section, { [key]: value });
  };

  const fieldError = (key: string) =>
    errors.find((e) => e.section === section && e.key === key)?.message;

  const renderField = (field: SettingField) => {
    const raw = config?.daemon?.[field.key as keyof typeof config.daemon];

    if (field.type === "select") {
      return (
        <SettingRow
          key={field.key}
          settingKey={field.key}
          label={field.label}
          description={field.description}
          error={fieldError(field.key)}
        >
          <select
            className={cn(
              "select select-bordered select-sm w-full @md:w-44",
              fieldError(field.key) && "select-error",
            )}
            value={(raw as string) ?? ""}
            onChange={(e) => handleChange(field.key, e.target.value)}
          >
            {field.options?.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </SettingRow>
      );
    }

    if (field.type === "number") {
      return (
        <SettingRow
          key={field.key}
          settingKey={field.key}
          label={field.label}
          description={field.description}
          error={fieldError(field.key)}
        >
          <DraftInput
            type="number"
            required
            className={cn(
              "input input-bordered input-sm w-full @md:w-28",
              fieldError(field.key) && "input-error",
            )}
            value={(raw as number) ?? 0}
            onCommit={(value) => handleChange(field.key, Number(value))}
            min={field.min}
            max={field.max}
            step={field.step}
          />
        </SettingRow>
      );
    }

    return (
      <SettingRow
        key={field.key}
        settingKey={field.key}
        label={field.label}
        description={field.description}
        error={fieldError(field.key)}
      >
        <DraftInput
          type="text"
          className={cn(
            "input input-bordered input-sm w-full @md:w-64",
            fieldError(field.key) && "input-error",
          )}
          value={(raw as string) ?? ""}
          onCommit={(value) => handleChange(field.key, value)}
          placeholder={field.placeholder}
        />
      </SettingRow>
    );
  };

  return (
    <div className={cn("space-y-0", className)}>
      <h2 className="text-lg font-semibold text-base-content mb-1">Daemon</h2>

      <DaemonStatusComponent />

      {DAEMON_FIELD_GROUPS.map((group) => (
        <Fragment key={group.title}>
          <SettingSectionHeader title={group.title} />
          {group.fields.map(renderField)}
        </Fragment>
      ))}
    </div>
  );
};

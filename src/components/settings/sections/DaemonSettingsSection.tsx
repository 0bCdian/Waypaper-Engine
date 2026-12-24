import type React from "react";
import { Fragment } from "react";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShallow } from "zustand/react/shallow";
import { DaemonStatusComponent } from "../DaemonStatusComponent";
import { SettingSectionHeader } from "../SettingRow";
import { SettingFieldRow } from "../SettingFieldRow";
import { DAEMON_FIELD_GROUPS } from "@/utils/settingsFields";
import type { ConfigSection } from "@/types/unifiedConfig";

export const DaemonSettingsSection: React.FC = () => {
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

  return (
    <div className="space-y-0">
      <h2 className="text-lg font-semibold text-base-content mb-1">Daemon</h2>

      <DaemonStatusComponent />

      {DAEMON_FIELD_GROUPS.map((group) => (
        <Fragment key={group.title}>
          <SettingSectionHeader title={group.title} />
          {group.fields.map((field) => (
            <SettingFieldRow
              key={field.key}
              field={field}
              value={config?.daemon?.[field.key as keyof typeof config.daemon]}
              error={fieldError(field.key)}
              onCommit={(value) => void handleChange(field.key, value)}
              textWidth="@md:w-64"
            />
          ))}
        </Fragment>
      ))}
    </div>
  );
};

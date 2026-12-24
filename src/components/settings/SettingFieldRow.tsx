import { cn } from "@/utils/cn";
import type { SettingField } from "@/utils/settingsFields";
import { DraftInput } from "./DraftInput";
import { SettingRow } from "./SettingRow";

export function SettingFieldRow({
  field,
  value,
  error,
  onCommit,
  textWidth,
}: {
  field: SettingField;
  value: unknown;
  error: string | undefined;
  onCommit: (value: unknown) => void;
  textWidth: string;
}) {
  const control = () => {
    switch (field.type) {
      case "checkbox":
        return (
          <input
            type="checkbox"
            className="toggle toggle-primary"
            checked={!!value}
            onChange={(e) => onCommit(e.target.checked)}
          />
        );
      case "select":
        return (
          <select
            className={cn(
              "select select-bordered select-sm w-full @md:w-44",
              error && "select-error",
            )}
            value={(value as string) ?? ""}
            onChange={(e) => onCommit(e.target.value)}
          >
            {field.options?.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        );
      case "number":
        return (
          <DraftInput
            type="number"
            required
            className={cn("input input-bordered input-sm w-full @md:w-28", error && "input-error")}
            value={(value as number) ?? 0}
            onCommit={(v) => onCommit(Number(v))}
            min={field.min}
            max={field.max}
            step={field.step}
          />
        );
      case "text":
        return (
          <DraftInput
            type="text"
            className={cn(
              "input input-bordered input-sm w-full",
              textWidth,
              error && "input-error",
            )}
            value={(value as string) ?? ""}
            onCommit={onCommit}
            placeholder={field.placeholder}
          />
        );
    }
  };

  return (
    <SettingRow
      settingKey={field.key}
      label={field.label}
      description={field.description}
      error={error}
    >
      {control()}
    </SettingRow>
  );
}

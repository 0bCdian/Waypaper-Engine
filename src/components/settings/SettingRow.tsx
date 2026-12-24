import type React from "react";
import { useId } from "react";
import { cn } from "@/utils/cn";
import { useSearchTarget } from "./useSearchTarget";

interface SettingRowProps {
  settingKey?: string;
  label: string;
  description?: string;
  children: React.ReactNode;
  error?: string;
  className?: string;
  /** When true the control is rendered below the label instead of beside it */
  stacked?: boolean;
}

export const SettingRow: React.FC<SettingRowProps> = ({
  settingKey,
  label,
  description,
  children,
  error,
  className,
  stacked = false,
}) => {
  const id = useId();
  const { ref } = useSearchTarget(settingKey);
  const labelId = `${id}-label`;
  const descId = `${id}-desc`;
  return (
    <div
      ref={ref}
      className={cn(
        "flex gap-3 @md:gap-4 py-4 border-b border-base-content/5",
        stacked ? "flex-col" : "flex-col @md:flex-row @md:items-center @md:justify-between",
        className,
      )}
      title={description}
    >
      <div className="min-w-0 flex-1">
        <div id={labelId} className="text-sm font-medium text-base-content">
          {label}
        </div>
        {description && (
          <span id={descId} className="sr-only">
            {description}
          </span>
        )}
        {error && <div className="text-xs text-error mt-1">{error}</div>}
      </div>
      <div
        role="group"
        aria-labelledby={labelId}
        aria-describedby={description ? descId : undefined}
        className={cn("flex-shrink-0", stacked ? "w-full" : "w-full @md:w-auto")}
      >
        {children}
      </div>
    </div>
  );
};

interface SettingSectionHeaderProps {
  title: string;
  children?: React.ReactNode;
  className?: string;
}

export const SettingSectionHeader: React.FC<SettingSectionHeaderProps> = ({
  title,
  children,
  className,
}) => (
  <div className={cn("pt-6 pb-2 first:pt-0", className)}>
    <div className="flex items-center justify-between">
      <div>
        <h3
          className="text-xs font-semibold uppercase tracking-wider"
          style={{ color: "var(--wp-text-muted)" }}
        >
          {title}
        </h3>
      </div>
      {children}
    </div>
  </div>
);

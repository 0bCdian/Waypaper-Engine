import type React from "react";
import { useEffect, useState } from "react";
import { cn } from "@/utils/cn";

const STATUS_POLL_MS = 5000;

type DaemonAction = "start" | "stop" | "restart";

const PENDING_LABELS: Record<DaemonAction, string> = {
  start: "Starting…",
  stop: "Stopping…",
  restart: "Restarting…",
};

const ACTION_ICONS: Record<DaemonAction, React.ReactNode> = {
  start: <path d="M6 4l14 8-14 8z" />,
  stop: <rect x="5" y="5" width="14" height="14" rx="1" />,
  restart: (
    <>
      <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8" />
      <path d="M21 3v5h-5" />
    </>
  ),
};

function runDaemonAction(action: DaemonAction): Promise<void> {
  const api = window.API_RENDERER;
  switch (action) {
    case "start":
      return api.startDaemon();
    case "stop":
      return api.stopDaemon();
    case "restart":
      return api.restartDaemon();
  }
}

function statusLabel(isRunning: boolean | null, pendingAction: DaemonAction | null): string {
  if (pendingAction) return PENDING_LABELS[pendingAction];
  if (isRunning === null) return "Checking…";
  return isRunning ? "Running" : "Stopped";
}

function statusColor(isRunning: boolean | null, pendingAction: DaemonAction | null): string {
  if (pendingAction || isRunning === null) return "bg-warning";
  return isRunning ? "bg-success" : "bg-error";
}

interface ActionButtonProps {
  action: DaemonAction;
  label: string;
  className?: string;
  pendingAction: DaemonAction | null;
  onRun: (action: DaemonAction) => void;
}

function ActionButton({ action, label, className, pendingAction, onRun }: ActionButtonProps) {
  return (
    <button
      type="button"
      onClick={() => onRun(action)}
      disabled={pendingAction !== null}
      className={cn("btn btn-sm", className)}
    >
      {pendingAction === action ? (
        <span className="loading loading-spinner size-4" />
      ) : (
        <svg
          className="size-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          {ACTION_ICONS[action]}
        </svg>
      )}
      {label}
    </button>
  );
}

export const DaemonStatusComponent: React.FC = () => {
  const [isRunning, setIsRunning] = useState<boolean | null>(null);
  const [pendingAction, setPendingAction] = useState<DaemonAction | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (pendingAction) return;

    let isCurrent = true;
    const refresh = async () => {
      const status = await window.API_RENDERER.getDaemonStatus();
      if (isCurrent) setIsRunning(status.isRunning);
    };
    void refresh();
    const interval = setInterval(() => void refresh(), STATUS_POLL_MS);

    return () => {
      isCurrent = false;
      clearInterval(interval);
    };
  }, [pendingAction]);

  const run = async (action: DaemonAction) => {
    setPendingAction(action);
    setError(null);
    try {
      await runDaemonAction(action);
      setIsRunning(action !== "stop");
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} the daemon`);
    }
    setPendingAction(null);
  };

  return (
    <div className="card bg-base-200 shadow-sm">
      <div className="card-body gap-3 p-4">
        <div className="flex min-h-8 flex-wrap items-center justify-between gap-3">
          <div role="status" className="flex items-center gap-2 text-sm font-medium">
            <span
              className={cn("size-3 rounded-full", statusColor(isRunning, pendingAction))}
              aria-hidden
            />
            {statusLabel(isRunning, pendingAction)}
          </div>

          <div className="flex gap-3">
            {isRunning === true && (
              <>
                <ActionButton
                  action="stop"
                  label="Stop"
                  className="btn-outline btn-error not-hover:border-[var(--wp-border-color)]"
                  pendingAction={pendingAction}
                  onRun={run}
                />
                <ActionButton
                  action="restart"
                  label="Restart"
                  pendingAction={pendingAction}
                  onRun={run}
                />
              </>
            )}
            {isRunning === false && (
              <ActionButton
                action="start"
                label="Start"
                className="btn-primary"
                pendingAction={pendingAction}
                onRun={run}
              />
            )}
          </div>
        </div>

        {error && (
          <p role="alert" className="text-sm text-error">
            {error}
          </p>
        )}
      </div>
    </div>
  );
};

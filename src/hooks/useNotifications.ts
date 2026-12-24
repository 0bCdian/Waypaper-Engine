import { useEffect } from "react";
import { useSettingsStore } from "../stores/settingsStore";
import { useToastStore } from "../stores/toastStore";
import { useNoBackendStore } from "../stores/noBackendStore";
import type {
  WallpaperChangedPayload,
  ProcessingCompletePayload,
  PlaylistStartedPayload,
  MonitorEventPayload,
} from "../../electron/daemon-go-types";
import { daemonClient } from "@/client";

export default function useNotifications(): void {
  const notificationsEnabled = useSettingsStore((s) => s.config?.app?.notifications);
  const addToast = useToastStore((s) => s.addToast);
  const showNoBackendBanner = useNoBackendStore((s) => s.show);

  useEffect(() => {
    if (!notificationsEnabled) return;
    if (!daemonClient?.on) return;

    const disposers: (() => void)[] = [];

    disposers.push(
      daemonClient.on("wallpaper_changed", (data: unknown) => {
        const payload = data as WallpaperChangedPayload;
        const monitors = payload?.monitors?.join(", ") ?? "unknown";
        addToast(`Wallpaper set on ${monitors}`, "success");
      }),
    );

    disposers.push(
      daemonClient.on("processing_complete", (data: unknown) => {
        const payload = data as ProcessingCompletePayload;
        const msg =
          payload?.failed > 0
            ? `Processing complete: ${payload.succeeded} images (${payload.failed} errors)`
            : `Processing complete: ${payload.succeeded} images`;
        addToast(msg, payload?.failed > 0 ? "warning" : "success");
      }),
    );

    disposers.push(
      daemonClient.on("playlist_started", (data: unknown) => {
        const payload = data as PlaylistStartedPayload;
        addToast(`Playlist started on ${payload.applied_to.join(", ")}`, "info");
      }),
    );

    disposers.push(
      daemonClient.on("playlist_stopped", () => {
        addToast("Playlist stopped", "info");
      }),
    );

    disposers.push(
      daemonClient.on("playlist_paused", () => {
        addToast("Playlist paused", "info");
      }),
    );

    disposers.push(
      daemonClient.on("playlist_resumed", () => {
        addToast("Playlist resumed", "info");
      }),
    );

    /* playlist_image_changed: omit toast — wallpaper_changed already confirms each apply */

    disposers.push(
      daemonClient.on("monitor_connected", (data: unknown) => {
        const payload = data as MonitorEventPayload;
        addToast(`Monitor connected: ${payload?.name ?? "unknown"}`, "info");
      }),
    );

    disposers.push(
      daemonClient.on("monitor_disconnected", (data: unknown) => {
        const payload = data as MonitorEventPayload;
        addToast(`Monitor disconnected: ${payload?.name ?? "unknown"}`, "warning");
      }),
    );

    disposers.push(
      daemonClient.on("backend_unavailable", (data: unknown) => {
        const payload = data as { message?: string; backend?: string; checked?: string[] };
        // "checked" field means no backends are installed at all → persistent banner.
        if (Array.isArray(payload?.checked)) {
          showNoBackendBanner();
          return;
        }
        const msg =
          payload?.message ??
          `Wallpaper backend (${payload?.backend ?? "unknown"}) is not available.`;
        addToast(msg, "error", 12_000);
      }),
    );

    disposers.push(
      daemonClient.on("wallpaper_restore_failed", (data: unknown) => {
        const payload = data as { backend: string; error: string };
        addToast(
          `Could not restore wallpaper: ${payload.error} (backend: ${payload.backend})`,
          "error",
          12_000,
        );
      }),
    );

    disposers.push(
      daemonClient.on("playlist_skipped_incompatible", (data: unknown) => {
        const payload = data as {
          playlist_name?: string;
          backend?: string;
          skipped?: number;
          skipped_items?: Array<{
            image_id?: number;
            media_type?: string;
            slot_index?: number;
          }>;
        };
        const backend = payload?.backend ?? "current backend";
        const first = payload?.skipped_items?.[0];
        const rest = (payload?.skipped ?? 0) - 1;
        const more = rest > 0 ? ` (${rest} more skipped)` : "";
        const msg =
          first != null
            ? `Backend ${String(backend)} does not support image ${String(first.image_id ?? "?")} (type ${String(first.media_type || "unknown")}) — skipping${more}`
            : `Skipped ${String(payload?.skipped ?? "some")} playlist items: ${String(backend)} does not support their media type`;
        addToast(msg, "warning", 8_000);
      }),
    );

    disposers.push(
      daemonClient.on("playlist_no_compatible_item", (data: unknown) => {
        const payload = data as {
          playlist_name: string;
          backend?: string;
          media_type?: string;
        };
        // Auto mode sends the media type no installed backend plays, instead of a backend.
        addToast(
          payload.backend
            ? `No items in "${payload.playlist_name}" are compatible with ${payload.backend}`
            : `Cannot play "${payload.playlist_name}": no installed backend supports ${payload.media_type} wallpapers`,
          "error",
          10_000,
        );
      }),
    );

    disposers.push(
      daemonClient.on("sse_disconnected", () => {
        addToast("Lost connection to daemon — reconnecting...", "warning");
      }),
    );

    disposers.push(
      daemonClient.on("sse_reconnected", () => {
        addToast("Reconnected to daemon", "success");
      }),
    );

    return () => {
      for (const dispose of disposers) dispose();
    };
  }, [notificationsEnabled, addToast, showNoBackendBanner]);
}

import { join } from "node:path";
import {
  Tray,
  app,
  type BrowserWindow,
  globalShortcut,
  nativeImage,
  powerMonitor,
  Notification,
} from "electron";

import { handleAtomRequests, registerAtomScheme } from "./atomProtocol";
import { logger } from "./logger";
import { spawnBundledDaemonAndExit } from "./daemonForward";
import { initWaypaperDaemon } from "../globals/startDaemons";
import { goDaemonClient } from "./goDaemonClient";
import { onTrayMenuChange, trayMenu } from "../globals/menus";
import { IPCManager } from "./managers/IPCManager";
import { APP_ICON, WindowManager } from "./managers/WindowManager";

registerAtomScheme();

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let windowManager: WindowManager;
let ipcManager: IPCManager;

function createMainWindow(): void {
  windowManager = new WindowManager();
  mainWindow = windowManager.createWindow();

  if (process.env.NODE_ENV === "development") {
    mainWindow.loadURL("http://localhost:5173");
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(join(__dirname, "../dist/index.html"));
  }

  if (process.env.NODE_ENV !== "development") {
    mainWindow.webContents.on("before-input-event", (event, input) => {
      if (
        input.key === "F5" ||
        (input.key === "r" && (input.control || input.meta)) ||
        (input.key === "R" && (input.control || input.meta) && input.shift)
      ) {
        event.preventDefault();
      }
    });
    mainWindow.setMenu(null);
  }

  ipcManager.registerWindow(mainWindow);
}

/**
 * Create or refresh the system tray icon and context menu.
 */
async function createAppTray(): Promise<void> {
  if (!tray) {
    const icon = nativeImage.createFromPath(APP_ICON);
    tray = new Tray(icon.resize({ width: 22, height: 22 }));
    tray.setToolTip("Waypaper Engine");
    tray.on("click", () => {
      if (mainWindow) {
        if (mainWindow.isVisible() && mainWindow.isFocused()) {
          mainWindow.hide();
        } else if (mainWindow.isVisible()) {
          mainWindow.focus();
        } else {
          mainWindow.show();
          mainWindow.focus();
        }
      }
    });
  }

  const menu = await trayMenu(app);
  tray.setContextMenu(menu);
}

async function initializeApp(): Promise<void> {
  try {
    ipcManager = new IPCManager();
    ipcManager.initialize();

    handleAtomRequests();

    logger.info("Initializing waypaper daemon...");
    const daemonStartup = initWaypaperDaemon();
    // The window loads while the daemon starts; every daemon request waits for the handshake.
    goDaemonClient.holdUntil(daemonStartup);
    createMainWindow();
    logger.info("Main window created");

    try {
      await daemonStartup;
      logger.info("Daemon initialized successfully");

      await goDaemonClient.connect();
      logger.info("Connected to daemon successfully");
      void windowManager.loadConfig();
    } catch (error) {
      logger.error({ err: error }, "Failed to initialize daemon");
      const { dialog: electronDialog } = await import("electron");
      electronDialog.showErrorBox(
        "Waypaper Engine — Daemon Error",
        `The daemon process failed to start. The application cannot function without it.\n\n${error instanceof Error ? error.message : String(error)}`,
      );
      app.exit(1);
      return;
    }

    createAppTray().then(
      () => logger.info("Tray icon created"),
      (error: unknown) => logger.error({ err: error }, "Failed to create tray icon"),
    );
    onTrayMenuChange(() => void createAppTray());

    setupNativeNotifications();

    // Resync daemon state when the system resumes from suspend — nothing else
    // in the stack knows a suspend happened, and cached state (e.g. monitors)
    // goes stale across it.
    powerMonitor.on("resume", () => {
      logger.info("system resumed from suspend; requesting state resync");
      ipcManager.notifySystemResumed();
    });
  } catch (error) {
    logger.error({ err: error }, "Failed to initialize application");
    throw error;
  }
}

/**
 * Show a native desktop notification when the user can't see in-app toasts
 * (window hidden to tray or minimized to taskbar) and notifications are enabled.
 */
function notifyIfHidden(title: string, body: string): void {
  if (mainWindow?.isVisible() && !mainWindow?.isMinimized()) return;
  if (!windowManager?.appConfig.notifications) return;
  new Notification({ title, body }).show();
}

/**
 * Send native desktop notifications for daemon events when the window is
 * hidden or minimized. In-app toasts handle the visible-window case on the
 * renderer side (useNotifications hook).
 *
 * Skipped: playlist_image_changed (fires too frequently for native notifications).
 */
function setupNativeNotifications(): void {
  goDaemonClient.on("wallpaper_changed", (data: Record<string, unknown>) => {
    const monitors = Array.isArray(data?.monitors)
      ? (data.monitors as string[]).join(", ")
      : "monitor";
    notifyIfHidden("Wallpaper Changed", `Wallpaper set on ${monitors}`);
  });

  goDaemonClient.on("processing_started", (data: Record<string, unknown>) => {
    const total = Number(data?.total ?? 0);
    notifyIfHidden("Import Started", `Importing ${total} images...`);
  });

  goDaemonClient.on("processing_complete", (data: Record<string, unknown>) => {
    const succeeded = Number(data?.succeeded ?? 0);
    const failed = Number(data?.failed ?? 0);
    const msg =
      failed > 0
        ? `Processing complete: ${succeeded} images (${failed} errors)`
        : `Processing complete: ${succeeded} images`;
    notifyIfHidden("Processing Complete", msg);
  });

  goDaemonClient.on("processing_cancelled", (data: Record<string, unknown>) => {
    const succeeded = Number(data?.succeeded ?? 0);
    const total = Number(data?.total ?? 0);
    notifyIfHidden("Import Cancelled", `Import cancelled (${succeeded}/${total} images imported)`);
  });

  goDaemonClient.on("playlist_started", (data: Record<string, unknown>) => {
    const monitors = (data.applied_to as string[]).join(", ");
    notifyIfHidden("Playlist Started", `Playlist started on ${monitors}`);
  });

  goDaemonClient.on("playlist_stopped", () => {
    notifyIfHidden("Playlist Stopped", "Playlist stopped");
  });

  goDaemonClient.on("playlist_paused", () => {
    notifyIfHidden("Playlist Paused", "Playlist paused");
  });

  goDaemonClient.on("playlist_resumed", () => {
    notifyIfHidden("Playlist Resumed", "Playlist resumed");
  });

  goDaemonClient.on("monitor_connected", (data: Record<string, unknown>) => {
    notifyIfHidden("Monitor Connected", `Monitor connected: ${String(data?.name ?? "unknown")}`);
  });

  goDaemonClient.on("monitor_disconnected", (data: Record<string, unknown>) => {
    notifyIfHidden(
      "Monitor Disconnected",
      `Monitor disconnected: ${String(data?.name ?? "unknown")}`,
    );
  });

  goDaemonClient.on("sseDisconnected", () => {
    notifyIfHidden("Daemon Connection Lost", "Lost connection to daemon — reconnecting...");
  });

  goDaemonClient.on("sseReconnected", () => {
    notifyIfHidden("Daemon Reconnected", "Reconnected to daemon");
  });
}

function setupAppEvents(): void {
  process.on("uncaughtException", (error) => {
    logger.error({ err: error }, "Uncaught Exception");
  });
  process.on("unhandledRejection", (reason) => {
    logger.error({ err: reason }, "Unhandled Rejection");
  });

  app.whenReady().then(async () => {
    try {
      if (process.env.NODE_ENV === "development") {
        globalShortcut.register("CommandOrControl+Shift+I", () => {
          if (mainWindow) {
            mainWindow.webContents.toggleDevTools();
          }
        });

        globalShortcut.register("CommandOrControl+R", () => {
          if (mainWindow) {
            mainWindow.reload();
          }
        });
      }

      await initializeApp();
    } catch (error) {
      logger.error({ err: error }, "Failed to start application");
      app.quit();
    }
  });

  app.on("window-all-closed", () => {
    app.quit();
  });

  // Lets the window "close" handler tell a real quit apart from close-to-tray.
  app.on("before-quit", () => {
    (app as unknown as Record<string, boolean>).isQuitting = true;
  });

  app.on("quit", () => {
    try {
      globalShortcut.unregisterAll();

      if (windowManager?.appConfig.kill_daemon_on_exit) {
        goDaemonClient.health.shutdown().catch((error) => {
          logger.error({ err: error }, "Failed to stop daemon");
        });
      }

      if (ipcManager) ipcManager.cleanup();
    } catch (error) {
      logger.error({ err: error }, "Error during shutdown");
    }
  });

  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function main(): void {
  // `--daemon`: spawn bundled waypaper-daemon detached, exit on spawn — do not
  // touch `app` / windows or Electron will fork helpers and race `process.exit`.
  if (spawnBundledDaemonAndExit(process.argv)) {
    return;
  }

  const gotTheLock = app.requestSingleInstanceLock();
  if (!gotTheLock) {
    app.quit();
    return;
  }

  setupAppEvents();
}

main();

/**
 * Electron UI Test Fixtures
 *
 * Launches the built app in a real Electron window connected to a test daemon.
 */

import { test as base, _electron, type ElectronApplication, type Page } from "@playwright/test";
import { join } from "node:path";
import { ROOT, buildDaemon, startDaemon, stopDaemon, waitForDaemon } from "./daemon";

export type UIFixtures = {
  electronApp: ElectronApplication;
  page: Page;
};

export const test = base.extend<UIFixtures>({
  electronApp: async ({}, use) => {
    const binaryPath = buildDaemon();
    const daemonCtx = startDaemon(binaryPath);
    await waitForDaemon(daemonCtx.socketPath);

    const electronBin = join(ROOT, "node_modules", "electron", "dist", "electron");
    const electronApp = await _electron.launch({
      executablePath: electronBin,
      args: [
        join(ROOT, "dist-electron", "main.js"),
        `--user-data-dir=${join(daemonCtx.dataDir, "electron")}`,
      ],
      env: {
        ...process.env,
        WAYPAPER_SOCKET: daemonCtx.socketPath,
        WAYPAPER_CONFIG: daemonCtx.configPath,
      },
    });

    await use(electronApp);

    await electronApp.close();
    stopDaemon(daemonCtx);
  },

  page: async ({ electronApp }, use) => {
    const page = await electronApp.firstWindow();
    await page.waitForLoadState("domcontentloaded");
    await use(page);
  },
});

export { expect } from "@playwright/test";

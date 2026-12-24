/**
 * E2E Test Fixtures
 *
 * Tests the daemon REST API directly over its Unix socket.
 * Each test gets a fresh daemon instance with isolated data directories.
 */

import { test as base } from "@playwright/test";
import {
  buildDaemon,
  httpRequestJSON,
  startDaemon,
  stopDaemon,
  waitForDaemon,
  type DaemonContext,
} from "./daemon";

export type TestFixtures = {
  daemon: DaemonContext;
  api: {
    get: (path: string) => Promise<{ status: number; data: unknown }>;
    post: (path: string, body?: unknown) => Promise<{ status: number; data: unknown }>;
    patch: (path: string, body?: unknown) => Promise<{ status: number; data: unknown }>;
    del: (path: string, body?: unknown) => Promise<{ status: number; data: unknown }>;
  };
};

export const test = base.extend<TestFixtures>({
  daemon: async ({}, use) => {
    const binaryPath = buildDaemon();
    const ctx = startDaemon(binaryPath);
    await waitForDaemon(ctx.socketPath);
    await use(ctx);
    stopDaemon(ctx);
  },

  api: async ({ daemon }, use) => {
    const sock = daemon.socketPath;
    await use({
      get: (path) => httpRequestJSON(sock, "GET", path),
      post: (path, body) => httpRequestJSON(sock, "POST", path, body),
      patch: (path, body) => httpRequestJSON(sock, "PATCH", path, body),
      del: (path, body?) => httpRequestJSON(sock, "DELETE", path, body),
    });
  },
});

export { expect } from "@playwright/test";

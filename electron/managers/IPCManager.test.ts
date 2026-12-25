// @vitest-environment node
import { expect, it, vi } from "vitest";
import { callDaemonApi } from "../daemonApi";
import { IPCManager } from "./IPCManager";

const { handlers, quit, shutdown } = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => Promise<unknown>>(),
  quit: vi.fn(),
  shutdown: vi.fn(),
}));

vi.mock("electron", () => ({
  app: { quit },
  ipcMain: {
    handle: (channel: string, handler: (...args: unknown[]) => Promise<unknown>) =>
      handlers.set(channel, handler),
    on: vi.fn(),
  },
  protocol: {},
}));
vi.mock("../daemonApi", () => ({ callDaemonApi: vi.fn() }));
vi.mock("../goDaemonClient", () => ({
  goDaemonClient: {
    on: vi.fn(),
    health: { shutdown },
    control: { getConfig: async () => ({ app: { kill_daemon_on_exit: true } }) },
  },
}));
vi.mock("../daemonLifecycle", () => ({
  restartDaemon: vi.fn(),
  startDaemon: vi.fn(),
  stopDaemon: vi.fn(),
}));
vi.mock("../logger", () => ({ logger: { child: vi.fn(), error: vi.fn(), warn: vi.fn() } }));

it("hands daemon errors to the page as an envelope with the daemon's text", async () => {
  vi.mocked(callDaemonApi).mockRejectedValue(new Error("no available backend supports video"));
  new IPCManager().initialize();

  await expect(handlers.get("daemon")?.({}, "setWallpaper", 1)).resolves.toEqual({
    success: false,
    error: "no available backend supports video",
  });
});

it("leaves stopping the daemon to the quit handler", async () => {
  new IPCManager().initialize();

  await handlers.get("exit-app")?.();

  expect(quit).toHaveBeenCalled();
  expect(shutdown).not.toHaveBeenCalled();
});

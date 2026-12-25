// @vitest-environment node
import { expect, it, vi } from "vitest";
import { IPCManager } from "./IPCManager";

const { handlers, quit, shutdown } = vi.hoisted(() => ({
  handlers: new Map<string, () => Promise<unknown>>(),
  quit: vi.fn(),
  shutdown: vi.fn(),
}));

vi.mock("electron", () => ({
  app: { quit },
  ipcMain: {
    handle: (channel: string, handler: () => Promise<unknown>) => handlers.set(channel, handler),
    listenerCount: () => 0,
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

it("leaves stopping the daemon to the quit handler", async () => {
  new IPCManager().initialize();

  await handlers.get("exit-app")?.();

  expect(quit).toHaveBeenCalled();
  expect(shutdown).not.toHaveBeenCalled();
});

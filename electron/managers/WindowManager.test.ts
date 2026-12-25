// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WindowManager } from "./WindowManager";

const { FakeWindow, localApp, daemonListeners, getConfig, openExternal } = vi.hoisted(() => {
  class FakeWindow {
    handlers = new Map<string, (...args: unknown[]) => void>();
    constructor(readonly options: { icon: string }) {}
    hide = vi.fn();
    show = vi.fn();
    webContents = { setWindowOpenHandler: vi.fn() };
    on(event: string, cb: (...args: unknown[]) => void) {
      this.handlers.set(event, cb);
    }
    once(event: string, cb: (...args: unknown[]) => void) {
      this.handlers.set(event, cb);
    }
    emit(event: string, ...args: unknown[]) {
      this.handlers.get(event)?.(...args);
    }
  }
  return {
    FakeWindow,
    localApp: { start_minimized: true, minimize_instead_of_close: false },
    daemonListeners: new Map<string, () => void>(),
    getConfig: vi.fn(),
    openExternal: vi.fn(),
  };
});
type FakeWindow = InstanceType<typeof FakeWindow>;

vi.mock("electron", () => ({ BrowserWindow: FakeWindow, app: {}, shell: { openExternal } }));
vi.mock("../config", () => ({ readConfig: () => ({ app: localApp }) }));
vi.mock("../goDaemonClient", () => ({
  goDaemonClient: {
    on: (event: string, cb: () => void) => daemonListeners.set(event, cb),
    control: { getConfig },
  },
}));
vi.mock("../logger", () => ({ logger: { warn: vi.fn() } }));

describe("WindowManager", () => {
  beforeEach(() => getConfig.mockReset());

  it("takes the window icon from the built files, the only ones packaged", () => {
    const win = new WindowManager().createWindow() as unknown as FakeWindow;

    expect(win.options.icon).toMatch(/dist\/app\.png$/);
  });

  it("opens web links in the browser and never in a window of the app", () => {
    const win = new WindowManager().createWindow() as unknown as FakeWindow;
    const open = win.webContents.setWindowOpenHandler.mock.calls[0]![0];

    expect(open({ url: "https://wallhaven.cc/w/vpv988" })).toEqual({ action: "deny" });
    expect(open({ url: "file:///etc/passwd" })).toEqual({ action: "deny" });

    expect(openExternal.mock.calls).toEqual([["https://wallhaven.cc/w/vpv988"]]);
  });

  it("honours start_minimized from the local config file without asking the daemon", () => {
    const win = new WindowManager().createWindow() as unknown as FakeWindow;
    win.emit("ready-to-show");

    expect(win.hide).toHaveBeenCalled();
    expect(win.show).not.toHaveBeenCalled();
    expect(getConfig).not.toHaveBeenCalled();
  });

  it("picks up close-to-tray changes from config_changed", async () => {
    getConfig.mockResolvedValue({ app: { minimize_instead_of_close: true } });
    const win = new WindowManager().createWindow() as unknown as FakeWindow;

    daemonListeners.get("config_changed")?.();
    await vi.waitFor(() => expect(getConfig).toHaveBeenCalled());
    await Promise.resolve();

    const preventDefault = vi.fn();
    win.emit("close", { preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    expect(win.hide).toHaveBeenCalled();
  });
});

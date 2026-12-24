// @vitest-environment node
import type { EventEmitter } from "node:events";
import { expect, it, vi } from "vitest";
import { goDaemonClient } from "../../electron/goDaemonClient";
import { onTrayMenuChange } from "../menus";

vi.mock("electron", () => ({ Menu: {} }));
vi.mock("../../electron/goDaemonClient", async () => {
  const { EventEmitter } = await import("node:events");
  return { goDaemonClient: new EventEmitter() };
});
vi.mock("../../electron/logger", () => ({ logger: {} }));

it("refreshes the tray for changes made anywhere, not only in its own menu", () => {
  const daemon = goDaemonClient as EventEmitter;
  const refresh = vi.fn();
  onTrayMenuChange(refresh);

  daemon.emit("playlist_paused", {});
  daemon.emit("gallery_changed", { domain: "history" });
  daemon.emit("gallery_changed", { domain: "images" });

  expect(refresh).toHaveBeenCalledTimes(2);
});

// @vitest-environment node
import { EventEmitter } from "node:events";
import { expect, it, vi } from "vitest";
import { goDaemonClient } from "./goDaemonClient";

const response = vi.hoisted(() => ({ current: null as EventEmitter | null }));
const daemon = vi.hoisted(() => ({ isDown: false, requests: 0 }));

vi.mock("node:http", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:http")>()),
  request: (_options: unknown, onResponse: (res: EventEmitter) => void) => {
    const res = Object.assign(new EventEmitter(), { setEncoding: () => {} });
    response.current = res;
    const req = new EventEmitter();
    daemon.requests++;
    return Object.assign(req, {
      end: () => (daemon.isDown ? req.emit("error", new Error("ECONNREFUSED")) : onResponse(res)),
    });
  },
}));

it("delivers each daemon event once, wherever the stream is split", () => {
  const stream =
    ': keepalive\n\nevent: image_processed\ndata: {"id":1}\n\nevent: image_processed\ndata: {"id":2}\n\n';
  const received: unknown[] = [];
  const forwarded = vi.fn();
  goDaemonClient.on("image_processed", (payload) => received.push(payload));
  goDaemonClient.on("sseEvent", forwarded);
  goDaemonClient.connectSSE();

  for (let split = 0; split <= stream.length; split++) {
    received.length = 0;
    response.current?.emit("data", stream.slice(0, split));
    response.current?.emit("data", stream.slice(split));
    expect(received, `split at ${split}`).toEqual([{ id: 1 }, { id: 2 }]);
  }
  expect(forwarded).toHaveBeenCalledWith("image_processed", { id: 1 });
});

it("keeps retrying the event stream until the daemon is back", () => {
  vi.useFakeTimers();
  const reconnected = vi.fn();
  goDaemonClient.on("sseReconnected", reconnected);

  daemon.isDown = true;
  daemon.requests = 0;
  response.current?.emit("end");
  vi.advanceTimersByTime(10_000);
  expect(daemon.requests).toBeGreaterThan(1);

  daemon.isDown = false;
  vi.advanceTimersByTime(60_000);
  expect(reconnected).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});

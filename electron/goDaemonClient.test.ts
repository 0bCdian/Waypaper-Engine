// @vitest-environment node
import { EventEmitter } from "node:events";
import { expect, it, vi } from "vitest";
import { goDaemonClient } from "./goDaemonClient";

const response = vi.hoisted(() => ({ current: null as EventEmitter | null }));

vi.mock("node:http", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:http")>()),
  request: (_options: unknown, onResponse: (res: EventEmitter) => void) => {
    const res = Object.assign(new EventEmitter(), { setEncoding: () => {} });
    response.current = res;
    return Object.assign(new EventEmitter(), { end: () => onResponse(res) });
  },
}));

it("delivers each daemon event once, wherever the stream is split", () => {
  const stream =
    ': keepalive\n\nevent: image_processed\ndata: {"id":1}\n\nevent: image_processed\ndata: {"id":2}\n\n';
  const received: unknown[] = [];
  goDaemonClient.on("image_processed", (payload) => received.push(payload));
  goDaemonClient.connectSSE();

  for (let split = 0; split <= stream.length; split++) {
    received.length = 0;
    response.current?.emit("data", stream.slice(0, split));
    response.current?.emit("data", stream.slice(split));
    expect(received, `split at ${split}`).toEqual([{ id: 1 }, { id: 2 }]);
  }
});

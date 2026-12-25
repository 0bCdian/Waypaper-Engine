// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { callDaemonApi } from "./daemonApi";
import { HttpTransport } from "./daemonClient/httpTransport";

vi.mock("electron", () => ({ protocol: {} }));

const request = vi.spyOn(HttpTransport.prototype, "request");
afterEach(() => request.mockReset());

it("sends a listed call to the daemon with the page's arguments", async () => {
  request.mockResolvedValue(undefined);

  await callDaemonApi("jumpToPlaylistImage", [7, 3]);

  expect(request).toHaveBeenCalledWith("POST", "/playlists/7/jump", { image_id: 3 });
});

it("gives images paths the page can load", async () => {
  request.mockResolvedValue({
    data: [{ id: 1, path: "/a.png", thumbnails: { "720p": "/t.webp" } }],
  });

  await expect(callDaemonApi("getImages", [])).resolves.toMatchObject({
    data: [{ path: "atom://a.png", thumbnails: { "720p": "atom://t.webp" } }],
  });
});

it.each([
  "constructor",
  "__proto__",
  "toString",
  "hasOwnProperty",
  "shutdown",
  "request",
  "t",
  "images",
  "",
])("refuses the unlisted call %j", async (name) => {
  await expect(callDaemonApi(name, [])).rejects.toThrow("unknown daemon call");
  expect(request).not.toHaveBeenCalled();
});

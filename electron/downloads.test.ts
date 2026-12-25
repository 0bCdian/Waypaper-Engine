// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { discardDownload, downloadForImport } from "./downloads";

afterEach(() => vi.unstubAllGlobals());

it.each([
  ["https://w.wallhaven.cc/full/vp/wallhaven-vpv988.jpg", "wallhaven-vpv988.jpg"],
  ["https://example.com/my%20beach.PNG?size=large", "my beach.PNG"],
  ["https://example.com/image.php?id=3", "image.jpg"],
  ["https://example.com/", "image.jpg"],
  ["https://example.com/..%2F..%2Fetc%2Fx.png", "x.png"],
])("names the download of %s and deletes it afterwards", async (url, name) => {
  vi.stubGlobal("fetch", async () => new Response("pixels"));

  const path = await downloadForImport(url);

  expect(basename(path)).toBe(name);
  expect(readFileSync(path, "utf8")).toBe("pixels");
  await discardDownload(path);
  expect(existsSync(dirname(path))).toBe(false);
});

it("never deletes a file it did not download", async () => {
  const dir = await mkdtemp(join(tmpdir(), "waypaper-test-"));
  const path = join(dir, "mine.png");
  await writeFile(path, "");

  await discardDownload(path);

  expect(existsSync(path)).toBe(true);
  await rm(dir, { recursive: true });
});

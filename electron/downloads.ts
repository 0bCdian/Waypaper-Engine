import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, parse } from "node:path";
import { IMAGE_EXTENSIONS } from "../shared/mediaExtensions";

const pendingImports = new Set<string>();

function fileNameFromUrl(url: string): string {
  const { name, ext } = parse(basename(decodeURIComponent(new URL(url).pathname)));
  const isImage = IMAGE_EXTENSIONS.includes(ext.slice(1).toLowerCase());
  return `${name.slice(0, 100) || "image"}${isImage ? ext : ".jpg"}`;
}

export async function downloadForImport(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);
  const content = Buffer.from(await res.arrayBuffer());
  const path = join(await mkdtemp(join(tmpdir(), "waypaper-")), fileNameFromUrl(url));
  await writeFile(path, content);
  pendingImports.add(path);
  return path;
}

/** The daemon has copied or rejected the file at `path`: delete it if we downloaded it. */
export async function discardDownload(path: string): Promise<void> {
  if (pendingImports.delete(path)) await rm(dirname(path), { recursive: true, force: true });
}

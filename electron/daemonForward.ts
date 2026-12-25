import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

import { daemonPath } from "./config";

const MARKER = "--daemon";

/** Daemon command after the first `--daemon` (`start` unless one is named), or null without it. */
export function sliceArgvAfterDaemonMarker(argv: readonly string[]): string[] | null {
  const idx = argv.indexOf(MARKER);
  if (idx === -1) {
    return null;
  }
  const args = argv.slice(idx + 1);
  return args[0] === undefined || args[0].startsWith("-") ? ["start", ...args] : args;
}

/**
 * When argv contains `--daemon`, spawn the bundled `waypaper-daemon` detached,
 * then exit this process as soon as the child has started
 *
 * @returns `true` if daemon forwarding was engaged — caller must **not** run
 * normal Electron startup (`requestSingleInstanceLock`, windows, etc.).
 */
export function spawnBundledDaemonAndExit(argv: string[]): boolean | never {
  const forwarded = sliceArgvAfterDaemonMarker(argv);
  if (forwarded === null) {
    return false;
  }

  const bin = daemonPath();
  if (!existsSync(bin)) {
    console.error(`waypaper-engine: bundled daemon not found at ${bin}`);
    process.exit(127);
  }

  const child = spawn(bin, forwarded, {
    detached: true,
    stdio: "ignore",
    env: process.env,
    shell: false,
  });

  child.once("error", (err) => {
    console.error(`waypaper-engine: failed to spawn daemon: ${err.message}`);
    process.exit(1);
  });

  child.once("spawn", () => {
    child.unref();
    process.exit(0);
  });

  return true;
}

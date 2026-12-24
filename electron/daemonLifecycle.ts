import { initWaypaperDaemon } from "../globals/startDaemons";
import { waitUntilHealthy } from "../globals/waitUntilHealthy";
import { goDaemonClient } from "./goDaemonClient";

const EXIT_DEADLINE_MS = 15_000;

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitForExit(pid: number): Promise<void> {
  await waitUntilHealthy(
    async () => {
      if (isProcessAlive(pid)) throw new Error("The daemon did not stop in time");
    },
    { deadlineMs: EXIT_DEADLINE_MS },
  );
}

export async function startDaemon(): Promise<void> {
  await initWaypaperDaemon();
  await goDaemonClient.connect();
}

export async function stopDaemon(): Promise<void> {
  const { pid } = await goDaemonClient.health.info();
  await goDaemonClient.health.shutdown();
  await waitForExit(pid);
}

export async function restartDaemon(): Promise<void> {
  await stopDaemon();
  await startDaemon();
}

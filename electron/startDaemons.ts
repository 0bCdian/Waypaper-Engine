import { spawn } from "child_process";
import { access, unlink } from "node:fs/promises";
import { parseArgs } from "node:util";
import { daemonPath, socketPath } from "./config";
import { HealthClient } from "./daemonClient/healthClient";
import { HttpTransport } from "./daemonClient/httpTransport";
import { logger } from "./logger";
import { waitUntilHealthy } from "./waitUntilHealthy";

const WAYPAPER_ENGINE_SOCKET_PATH = socketPath();
const { values } = parseArgs({
  args: process.argv,
  options: { debug: { type: "boolean", default: false } },
  strict: false,
});

// Separate from goDaemonClient, whose requests wait for this startup to finish.
const startupHealth = new HealthClient(new HttpTransport(WAYPAPER_ENGINE_SOCKET_PATH));
const checkHealth = () => startupHealth.healthCheck(500);

export async function initWaypaperDaemon() {
  try {
    // Clean up any existing socket file and processes
    try {
      await access(WAYPAPER_ENGINE_SOCKET_PATH);
      logger.info("Found existing socket file, cleaning up...");
      // Try to connect to existing daemon first
      try {
        // An existing socket may belong to a daemon that is still starting.
        await waitUntilHealthy(checkHealth, { intervalMs: 50, deadlineMs: 1000 });
        logger.info("Existing daemon is responsive, using it");
        return;
      } catch {
        logger.info("Existing daemon is not responsive, cleaning up socket");
        await unlink(WAYPAPER_ENGINE_SOCKET_PATH);
      }
    } catch {
      // Socket doesn't exist, proceed to start daemon
      logger.info("No existing socket file found");
    }

    const daemon = daemonPath();
    const daemonArgs = values.debug === true ? ["start", "-l", "debug"] : ["start"];
    logger.info(`Starting waypaper-daemon at: ${daemon} ${daemonArgs.join(" ")}`);

    const output = spawn(daemon, daemonArgs, {
      stdio: "ignore",
      shell: true,
      detached: true,
      env: { ...process.env },
    });
    output.unref();

    logger.info(`Daemon process spawned with PID: ${output.pid}`);

    output.on("error", (error) => {
      logger.error({ err: error }, "Go daemon spawn error");
    });

    output.on("exit", (code, signal) => {
      logger.error(`Go daemon exited with code ${code}, signal ${signal}`);
    });

    try {
      await waitUntilHealthy(checkHealth, {
        intervalMs: 50,
        deadlineMs: 10_000,
      });
    } catch (error) {
      if (!output.killed) output.kill("SIGTERM");
      throw new Error("Daemon failed to become ready within 10s", { cause: error });
    }

    logger.info("Waypaper daemon started successfully");
  } catch (error) {
    logger.error({ err: error }, "Failed to start waypaper-daemon");
    throw new Error(
      `Could not start waypaper-daemon: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

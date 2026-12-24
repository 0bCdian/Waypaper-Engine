import { parseArgs } from "node:util";
import { daemonPath as resolveDaemonPath } from "../electron/config";

export { logger } from "../electron/logger";

export const daemonPath = resolveDaemonPath();

const { values } = parseArgs({
  args: process.argv,
  options: {
    debug: {
      type: "boolean",
      default: false,
    },
  },
  strict: false,
});

export const isDebugMode = values.debug === true;

import pino from "pino";
import { logSettings } from "./config";

const settings = logSettings();

const level = process.env.WAYPAPER_LOG_LEVEL || settings.level;

const maxSize = settings.maxSizeMb * 1024 * 1024;

export const logger = pino({
  level,
  transport: {
    targets: [
      {
        target: "pino-roll",
        options: {
          file: settings.file,
          size: maxSize,
          mkdir: true,
        },
        level,
      },
      {
        target: "pino/file",
        options: { destination: 2 },
        level,
      },
    ],
  },
});

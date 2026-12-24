// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { socketPath } from "./config";

describe("socketPath", () => {
  let configHome: string;

  beforeEach(() => {
    configHome = mkdtempSync(join(tmpdir(), "wp-config-"));
    mkdirSync(join(configHome, "waypaper-engine"));
    vi.stubEnv("XDG_CONFIG_HOME", configHome);
    vi.stubEnv("XDG_RUNTIME_DIR", "/run/user/1");
    vi.stubEnv("WAYPAPER_CONFIG", "");
    vi.stubEnv("WAYPAPER_SOCKET", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(configHome, { recursive: true, force: true });
  });

  it("expands variables in the configured path as the daemon does", () => {
    writeFileSync(
      join(configHome, "waypaper-engine", "config.toml"),
      '[daemon]\nsocket_path = "${XDG_RUNTIME_DIR}/custom.sock"\n',
    );

    expect(socketPath()).toBe("/run/user/1/custom.sock");
  });

  it("falls back to the daemon's directory without a runtime dir", () => {
    vi.stubEnv("XDG_RUNTIME_DIR", "");

    expect(socketPath()).toBe(
      join(tmpdir(), `waypaper-engine-${process.getuid?.()}`, "waypaper-engine.sock"),
    );
  });
});

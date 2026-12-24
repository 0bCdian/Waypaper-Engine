import { describe, expect, it } from "vitest";
import { unwrapIPCResponse } from "./ipcEnvelope";

describe("unwrapIPCResponse", () => {
  it("returns inner data when response is successful", () => {
    const out = unwrapIPCResponse<{ ok: boolean }>("test-channel", {
      success: true,
      data: { ok: true },
    });
    expect(out).toEqual({ ok: true });
  });

  it("throws when wrapped response is unsuccessful", () => {
    expect(() => unwrapIPCResponse("test-channel", { success: false, error: "failed" })).toThrow(
      "failed",
    );
  });
});

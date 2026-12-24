import { describe, expect, it } from "vitest";
import { NEUTRAL_SHADERTOY_MOUSE } from "./shaderPreviewSchedule";

describe("NEUTRAL_SHADERTOY_MOUSE", () => {
  it("is released-pattern vec4", () => {
    expect(NEUTRAL_SHADERTOY_MOUSE[0]).toBe(0);
    expect(NEUTRAL_SHADERTOY_MOUSE[1]).toBe(0);
    expect(NEUTRAL_SHADERTOY_MOUSE[2]).toBeLessThan(0);
    expect(NEUTRAL_SHADERTOY_MOUSE[3]).toBeLessThan(0);
  });
});

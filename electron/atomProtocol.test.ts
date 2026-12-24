// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { atomPathToFs, toAtomUrl } from "./atomProtocol";

vi.mock("electron", () => ({ protocol: {} }));
vi.mock("./logger", () => ({ logger: {} }));

describe("atom paths", () => {
  it("converts an absolute path to atom:// and back", () => {
    expect(toAtomUrl("/home/user/file.png")).toBe("atom://home/user/file.png");
    expect(atomPathToFs("atom://home/user/file.png")).toBe("/home/user/file.png");
  });

  it("leaves plain paths unchanged", () => {
    expect(atomPathToFs("/tmp/x")).toBe("/tmp/x");
  });
});

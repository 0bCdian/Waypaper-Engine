import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Card } from "../Card";

describe("Card", () => {
  it("wraps children in .wp-card", () => {
    const { getByText } = render(<Card>x</Card>);
    expect(getByText("x").className).toContain("wp-card");
  });

  it("forwards className", () => {
    const { getByText } = render(<Card className="extra">q</Card>);
    expect(getByText("q").className).toContain("extra");
  });
});

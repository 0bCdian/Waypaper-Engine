import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DraftInput } from "../DraftInput";

describe("DraftInput", () => {
  const renderNumber = (value: number, step: number) => {
    const save = vi.fn();
    render(<DraftInput type="number" required value={value} step={step} min={0} onCommit={save} />);
    return { save, input: screen.getByRole("spinbutton") };
  };

  it("saves nothing when a field is only tabbed through", async () => {
    const { save } = renderNumber(100, 50);
    await userEvent.tab();
    await userEvent.tab();
    expect(save).not.toHaveBeenCalled();
  });

  it.each([
    [50, "75"],
    [0.1, "1.25"],
  ])("accepts a value off a step of %s: %s", async (step, typed) => {
    const { save, input } = renderNumber(100, step);
    await userEvent.clear(input);
    await userEvent.type(input, `${typed}{Enter}`);
    expect(save.mock.calls).toEqual([[typed]]);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createMockAPI } from "../../../test/mocks/apiRenderer";
import { DaemonStatusComponent } from "../DaemonStatusComponent";

describe("DaemonStatusComponent", () => {
  let api: ReturnType<typeof createMockAPI>;

  beforeEach(() => {
    vi.useFakeTimers();
    api = createMockAPI();
    Object.defineProperty(window, "API_RENDERER", { value: api, configurable: true });
  });
  afterEach(() => vi.useRealTimers());

  const renderCard = async () => {
    render(<DaemonStatusComponent />);
    await act(async () => {});
  };

  it("holds its state while an action runs and switches as soon as it ends", async () => {
    let finishStop = () => {};
    api.stopDaemon = vi.fn(() => new Promise<void>((resolve) => (finishStop = resolve)));
    await renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));

    api.getDaemonStatus = vi.fn().mockResolvedValue({ isRunning: false });
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(screen.getByRole("status")).toHaveTextContent("Stopping…");
    expect(screen.getByRole("button", { name: "Restart" })).toBeDisabled();

    await act(async () => finishStop());
    expect(screen.getByRole("status")).toHaveTextContent("Stopped");
    expect(screen.getByRole("button", { name: "Start" })).toBeEnabled();
  });

  it("keeps a failed action's error across status polls", async () => {
    api.restartDaemon = vi.fn().mockRejectedValue(new Error("no luck"));
    await renderCard();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Restart" })));
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(screen.getByRole("alert")).toHaveTextContent("no luck");
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("zustand/react/shallow", () => ({
  useShallow: (fn: (...args: unknown[]) => unknown) => fn,
}));

const mockRegister = vi.fn();
const mockSetMonitorSelection = vi.fn();
const mockReQueryMonitors = vi.fn().mockResolvedValue(undefined);

let mockMonitorsList: {
  name: string;
  width: number;
  height: number;
  x: number;
  y: number;
  scale: number;
  refresh_rate: number;
  transform: number;
}[] = [];

let mockMonitorSelection = {
  selectedMonitors: [] as string[],
  mode: "individual" as "individual" | "clone" | "extend",
};

vi.mock("../../../stores/monitors", () => ({
  useMonitorStore: Object.assign(
    (selector: (s: Record<string, unknown>) => unknown) =>
      selector({
        monitorSelection: mockMonitorSelection,
        monitorsList: mockMonitorsList,
        setMonitorSelection: mockSetMonitorSelection,
        reQueryMonitors: mockReQueryMonitors,
      }),
    { getState: () => ({ monitorSelection: mockMonitorSelection }) },
  ),
}));

vi.mock("../../../stores/modalStore", () => ({
  useModalStore: {
    getState: () => ({
      register: mockRegister,
      unregister: vi.fn(),
      open: vi.fn(),
    }),
  },
}));

vi.mock("../Monitor", () => ({
  MonitorComponent: ({
    monitor,
    onToggle,
  }: {
    monitor: { name: string };
    onToggle: () => void;
  }) => (
    <button type="button" data-testid={`monitor-${monitor.name}`} onClick={onToggle}>
      {monitor.name}
    </button>
  ),
}));

HTMLDialogElement.prototype.showModal = HTMLDialogElement.prototype.showModal ?? vi.fn();
HTMLDialogElement.prototype.close = HTMLDialogElement.prototype.close ?? vi.fn();

import Monitors from "../MonitorsModal";

function makeMonitor(name: string, x = 0, y = 0): (typeof mockMonitorsList)[number] {
  return {
    name,
    width: 1920,
    height: 1080,
    x,
    y,
    scale: 1,
    refresh_rate: 60,
    transform: 0,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockMonitorsList = [];
  mockMonitorSelection = { selectedMonitors: [], mode: "individual" };
});

describe("MonitorsModal", () => {
  it("renders title and display mode dropdown", () => {
    mockMonitorsList = [makeMonitor("HDMI-A-1")];

    render(<Monitors />);

    expect(screen.getByText("Choose display")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { hidden: true })).toBeInTheDocument();
    expect(screen.getByText("Wallpaper per display")).toBeInTheDocument();
    expect(screen.getByText("Stretch single wallpaper")).toBeInTheDocument();
    expect(screen.getByText("Clone single wallpaper")).toBeInTheDocument();
  });

  it("renders monitor entries from store", () => {
    mockMonitorsList = [makeMonitor("HDMI-A-1"), makeMonitor("DP-1", 1920, 0)];

    render(<Monitors />);

    expect(screen.getByTestId("monitor-HDMI-A-1")).toBeInTheDocument();
    expect(screen.getByTestId("monitor-DP-1")).toBeInTheDocument();
  });

  it("shows error when no monitors selected and Save clicked", async () => {
    const user = userEvent.setup();
    mockMonitorsList = [makeMonitor("HDMI-A-1")];

    render(<Monitors />);

    await user.click(screen.getByRole("button", { name: "Save", hidden: true }));

    await waitFor(() => {
      expect(screen.getByText("Select at least one display")).toBeInTheDocument();
    });
  });

  it("shows error about needing 2+ displays in clone mode", async () => {
    const user = userEvent.setup();
    mockMonitorsList = [makeMonitor("HDMI-A-1")];
    mockMonitorSelection = { selectedMonitors: ["HDMI-A-1"], mode: "clone" };

    render(<Monitors />);

    const dropdown = screen.getByRole("combobox", { hidden: true });
    await user.selectOptions(dropdown, "clone");
    await user.click(screen.getByRole("button", { name: "Save", hidden: true }));

    await waitFor(() => {
      expect(screen.getByText("Select at least two displays")).toBeInTheDocument();
    });
  });

  it("scales stacked monitors to fit the preview box (issue #225)", () => {
    // 1600x900 window → preview box of 920x480 (min(70vw, 920) x min(55vh, 480))
    const originalWidth = window.innerWidth;
    const originalHeight = window.innerHeight;
    Object.defineProperty(window, "innerWidth", { value: 1600, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });

    try {
      // Two 2560x1440 monitors stacked vertically: bbox 2560x2880, height binds.
      const top = { ...makeMonitor("DP-1"), width: 2560, height: 1440 };
      const bottom = { ...makeMonitor("eDP-1", 0, 1440), width: 2560, height: 1440 };
      mockMonitorsList = [top, bottom];

      render(<Monitors />);

      const scale = 480 / 2880;
      const layout = screen.getByTestId("monitor-layout");
      expect(parseFloat(layout.style.width)).toBeCloseTo(2560 * scale, 1);
      expect(parseFloat(layout.style.height)).toBeCloseTo(480, 1);

      const bottomWrapper = screen.getByTestId("monitor-eDP-1").parentElement as HTMLElement;
      expect(parseFloat(bottomWrapper.style.top)).toBeCloseTo(1440 * scale, 1);
    } finally {
      Object.defineProperty(window, "innerWidth", { value: originalWidth, configurable: true });
      Object.defineProperty(window, "innerHeight", { value: originalHeight, configurable: true });
    }
  });

  it("calls setMonitorSelection on valid individual submit", async () => {
    const user = userEvent.setup();
    mockMonitorsList = [makeMonitor("HDMI-A-1")];
    mockMonitorSelection = { selectedMonitors: ["HDMI-A-1"], mode: "individual" };

    render(<Monitors />);

    await user.click(screen.getByRole("button", { name: "Save", hidden: true }));

    await waitFor(() => {
      expect(mockSetMonitorSelection).toHaveBeenCalledWith({
        selectedMonitors: ["HDMI-A-1"],
        mode: "individual",
      });
    });
  });

  it("drops an unsaved choice when the modal is opened again", async () => {
    const user = userEvent.setup();
    mockMonitorsList = [makeMonitor("HDMI-A-1"), makeMonitor("DP-1", 1920, 0)];
    mockMonitorSelection = { selectedMonitors: ["HDMI-A-1"], mode: "individual" };
    render(<Monitors />);

    await user.click(screen.getByTestId("monitor-DP-1"));
    act(() => mockRegister.mock.calls[0]![1].showModal());
    await user.click(screen.getByRole("button", { name: "Save", hidden: true }));

    expect(mockSetMonitorSelection).toHaveBeenCalledWith({
      selectedMonitors: ["HDMI-A-1"],
      mode: "individual",
    });
  });
});

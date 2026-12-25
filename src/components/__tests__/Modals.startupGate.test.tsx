import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act } from "@testing-library/react";
import { useStartupIntroGateStore } from "../../stores/startupIntroGateStore";

vi.mock("zustand/react/shallow", () => ({
  useShallow: (fn: (...args: unknown[]) => unknown) => fn,
}));

const openSpy = vi.fn();

vi.mock("../../stores/modalStore", () => ({
  useModalStore: {
    getState: () => ({
      open: openSpy,
      close: vi.fn(),
      register: vi.fn(),
      unregister: vi.fn(),
    }),
  },
}));

vi.mock("../../stores/settingsStore", () => ({
  useSettingsStore: (selector: (s: { config: unknown }) => unknown) =>
    selector({
      config: {
        app: { show_monitor_modal_on_start: true },
      },
    }),
}));

vi.mock("../../stores/playlist", () => ({
  usePlaylistStore: (selector: (s: { playlist: { name: string } }) => unknown) =>
    selector({ playlist: { name: "p" } }),
}));

vi.mock("../../stores/monitors", () => ({
  useMonitorStore: (selector: (s: unknown) => unknown) =>
    selector({ monitorsList: [{ name: "DP-1" }] }),
}));

vi.mock("@/client", () => ({
  daemonClient: {
    getPlaylists: vi.fn().mockResolvedValue([]),
    on: vi.fn(() => () => {}),
  },
}));

vi.mock("../settings/SettingsModal", () => ({ SettingsModal: () => null }));
vi.mock("../playlist/LoadPlaylistModal", () => ({ default: () => null }));
vi.mock("../playlist/SavePlaylistModal", () => ({ default: () => null }));
vi.mock("../playlist/AddToPlaylistModal", () => ({ default: () => null }));
vi.mock("../playlist/PlaylistConfigurationModal", () => ({ default: () => null }));
vi.mock("../gallery/AdvancedFiltersModal", () => ({ default: () => null }));
vi.mock("../gallery/GalleryFilterCheatsheetModal", () => ({ default: () => null }));
vi.mock("../gallery/FolderImportModal", () => ({ default: () => null }));
vi.mock("../gallery/FolderPickerModal", () => ({ default: () => null }));
vi.mock("../monitors/MonitorsModal", () => ({ default: () => null }));

import Modals from "../Modals";

describe("Modals startup gate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useStartupIntroGateStore.setState({ introFinished: false });
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not open monitors modal until startup intro has finished", async () => {
    render(<Modals />);

    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(openSpy).not.toHaveBeenCalled();

    await act(async () => {
      useStartupIntroGateStore.setState({ introFinished: true });
    });

    expect(openSpy).toHaveBeenCalledWith("monitors");
  });
});

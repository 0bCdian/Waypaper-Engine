import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import WallhavenPage from "../Wallhaven";
import {
  readPersistedSettingsSection,
  SETTINGS_ACTIVE_SECTION_STORAGE_KEY,
} from "../../utils/settingsNavStorage";
import { useSettingsStore } from "../../stores/settingsStore";
import { useWallhavenStore, type WallhavenWallpaper } from "../../stores/wallhavenStore";

vi.mock("@/client", () => ({
  daemonClient: { on: vi.fn(() => vi.fn()), updateConfigSection: vi.fn() },
}));

const wallpaper = (id: string) =>
  ({
    id,
    resolution: "1920x1080",
    purity: "sfw",
    category: "general",
    file_type: "image/png",
    file_size: 1,
    views: 1,
    favorites: 1,
    colors: [],
    path: `/${id}`,
    thumbs: { small: `/small/${id}`, large: `/large/${id}`, original: "" },
  }) as unknown as WallhavenWallpaper;

const downloadImportAndSet = vi.fn().mockResolvedValue(undefined);
const card = (id: string) =>
  screen.getByRole("button", { name: `Set Wallhaven ${id} as wallpaper` });
const selectedIds = () => [...useWallhavenStore.getState().selectedWallpapers];

describe("Wallhaven cards", () => {
  beforeEach(() => {
    downloadImportAndSet.mockClear();
    useSettingsStore.setState({
      config: { wallhaven: { enabled: true, scroll_mode: "paginated" } } as never,
    });
    useWallhavenStore.setState({
      results: [wallpaper("a"), wallpaper("b")],
      selectedWallpapers: new Set(),
      selectedWallpaper: null,
      downloadImportAndSet,
    });
    render(<WallhavenPage />);
  });

  it("selects on click and extends the selection with Ctrl", () => {
    fireEvent.click(card("a"));
    fireEvent.click(card("b"));
    expect(selectedIds()).toEqual(["b"]);
    fireEvent.click(card("a"), { ctrlKey: true });
    expect(selectedIds()).toEqual(["b", "a"]);
  });

  it("sets the wallpaper on double click without opening the details", () => {
    fireEvent.doubleClick(card("a"));
    expect(downloadImportAndSet).toHaveBeenCalledOnce();
    expect(useWallhavenStore.getState().selectedWallpaper).toBeNull();
  });

  it("opens the details without changing the selection", () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Details" })[1]!);
    expect(useWallhavenStore.getState().selectedWallpaper?.id).toBe("b");
    expect(selectedIds()).toEqual([]);
  });

  it("leaves Enter on a button inside the details to that button", () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Details" })[0]!);
    const overlay = screen.getByRole("button", { name: "Close modal" });
    const inner = within(overlay).getAllByRole("button")[0]!;

    expect(fireEvent.keyDown(inner, { key: "Enter" })).toBe(true);
    expect(useWallhavenStore.getState().selectedWallpaper).not.toBeNull();
    fireEvent.keyDown(overlay, { key: "Enter" });
    expect(useWallhavenStore.getState().selectedWallpaper).toBeNull();
  });

  it("opens the Wallhaven section from its settings button", () => {
    localStorage.setItem(SETTINGS_ACTIVE_SECTION_STORAGE_KEY, "daemon");
    act(() => {
      useSettingsStore.setState({ config: { wallhaven: { enabled: false } } as never });
    });
    fireEvent.click(screen.getByRole("button", { name: /Wallhaven settings/i }));
    expect(readPersistedSettingsSection()).toBe("wallhaven");
  });
});

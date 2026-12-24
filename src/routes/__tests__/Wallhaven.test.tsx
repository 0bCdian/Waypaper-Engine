import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import WallhavenPage from "../Wallhaven";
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
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import type { rendererImage } from "../../../types/rendererTypes";

const mockAddImagesToPlaylist = vi.fn();
const mockRemoveImagesFromPlaylist = vi.fn();
const mockAddToSelectedImages = vi.fn();
const mockRemoveFromSelectedImages = vi.fn();
const mockSetSelectedImages = vi.fn();
const mockOpenDetail = vi.fn();
const mockOpenContextMenu = vi.fn();
const mockAddToast = vi.fn();
const mockBuildImageMenuItems = vi.fn().mockReturnValue([]);

let mockPlaylistState = {
  addImagesToPlaylist: mockAddImagesToPlaylist,
  removeImagesFromPlaylist: mockRemoveImagesFromPlaylist,
  playlist: { configuration: { type: "interval" }, images: [] },
  playlistImagesSet: new Set<number>(),
};

let mockImagesState = {
  addToSelectedImages: mockAddToSelectedImages,
  removeFromSelectedImages: mockRemoveFromSelectedImages,
  selectedImages: new Set<number>(),
  setSelectedImages: mockSetSelectedImages,
  clearSelection: vi.fn(),
  renameImage: vi.fn(),
};

let mockMonitorState = {
  monitorSelection: {
    selectedMonitors: ["HDMI-A-1"],
    mode: "individual" as const,
  },
  monitorsList: [],
};

vi.mock("zustand/react/shallow", () => ({
  useShallow: (fn: Function) => fn,
}));

vi.mock("../../../hooks/useInlineRename", () => ({
  useInlineRename: () => ({
    isRenaming: false,
    startRename: vi.fn(),
    inputProps: {},
  }),
}));

vi.mock("@dnd-kit/react", () => ({
  useDraggable: () => ({ ref: { current: null }, isDragging: false }),
}));

vi.mock("react-hotkeys-hook", () => ({
  isHotkeyPressed: vi.fn().mockReturnValue(false),
}));

vi.mock("../../../stores/monitors", () => ({
  useMonitorStore: Object.assign(
    (selector: (s: typeof mockMonitorState) => unknown) => selector(mockMonitorState),
    { getState: () => mockMonitorState },
  ),
}));

vi.mock("../../../stores/playlist", () => ({
  usePlaylistStore: Object.assign(
    (selector: (s: typeof mockPlaylistState) => unknown) => selector(mockPlaylistState),
    { getState: () => mockPlaylistState, setState: vi.fn() },
  ),
}));

vi.mock("../../../stores/images", () => ({
  useImagesStore: Object.assign(
    (selector: (s: typeof mockImagesState) => unknown) => selector(mockImagesState),
    { getState: () => ({ ...mockImagesState, imagesMap: new Map() }) },
  ),
}));

vi.mock("../../../stores/designSystemStore", () => ({
  useDesignSystemStore: () => false,
}));

vi.mock("../../../stores/imageDetailStore", () => ({
  useImageDetailStore: (selector: (s: { open: typeof mockOpenDetail }) => unknown) =>
    selector({ open: mockOpenDetail }),
}));

vi.mock("../../../stores/contextMenuStore", () => ({
  useContextMenuStore: () => mockOpenContextMenu,
}));

vi.mock("../../../stores/toastStore", () => ({
  useToastStore: () => mockAddToast,
}));

vi.mock("../../../menus/contextMenuItems", () => ({
  buildImageMenuItems: (...args: unknown[]) => mockBuildImageMenuItems(...args),
}));

vi.mock("../../../utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import ImageCard from "../ImageCard";
import { useLiveWallpaperStore } from "../../../stores/liveWallpaperStore";

function sampleRendererImage(id: number): rendererImage {
  return {
    id,
    name: `image_${id}.jpg`,
    path: `/tmp/images/image_${id}.jpg`,
    media_type: "image",
    duration: 0,
    width: 1920,
    height: 1080,
    format: "jpg",
    file_size: 1024000,
    checksum: `sha256:abc${id}`,
    tags: ["nature", "landscape"],
    colors: ["#ff0000", "#00ff00"],
    imported_at: new Date().toISOString(),
    source_path: `/home/user/wallpapers/image_${id}.jpg`,
    thumbnails: {
      default: `/tmp/thumbs/${id}_default.jpg`,
      "720p": `/tmp/thumbs/${id}_720p.jpg`,
      "1080p": `/tmp/thumbs/${id}_1080p.jpg`,
    },
    preview_path: "",
    folder_id: null,
    time: null,
  };
}

beforeEach(() => {
  vi.clearAllMocks();

  mockPlaylistState = {
    addImagesToPlaylist: mockAddImagesToPlaylist,
    removeImagesFromPlaylist: mockRemoveImagesFromPlaylist,
    playlist: { configuration: { type: "interval" }, images: [] },
    playlistImagesSet: new Set<number>(),
  };

  mockImagesState = {
    addToSelectedImages: mockAddToSelectedImages,
    removeFromSelectedImages: mockRemoveFromSelectedImages,
    selectedImages: new Set<number>(),
    setSelectedImages: mockSetSelectedImages,
    clearSelection: vi.fn(),
    renameImage: vi.fn(),
  };

  mockMonitorState = {
    monitorSelection: {
      selectedMonitors: ["HDMI-A-1"],
      mode: "individual" as const,
    },
    monitorsList: [],
  };
});

describe("ImageCard", () => {
  it("double-click calls goDaemon.setWallpaper with correct args", () => {
    const img = sampleRendererImage(1);
    render(<ImageCard Image={img} />);

    const btn = screen.getByRole("button", {
      name: /Set image_1\.jpg as wallpaper/,
    });
    fireEvent.doubleClick(btn);

    expect(window.API_RENDERER.goDaemon.setWallpaper).toHaveBeenCalledWith(
      1,
      undefined,
      "individual",
      ["HDMI-A-1"],
    );
  });

  it("click and right-click select only this image, the checkbox does not", () => {
    render(<ImageCard Image={sampleRendererImage(1)} />);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(mockSetSelectedImages).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("image_1.jpg"));
    fireEvent.contextMenu(screen.getByText("image_1.jpg"));
    expect(mockSetSelectedImages.mock.calls).toEqual([[new Set([1])], [new Set([1])]]);
    expect(mockOpenContextMenu).toHaveBeenCalledOnce();
  });

  it("tags the image with the displays showing it", () => {
    useLiveWallpaperStore.setState({ displaysByImage: new Map([[1, "DP-1, DP-2"]]) });
    render(<ImageCard Image={sampleRendererImage(1)} />);
    render(<ImageCard Image={sampleRendererImage(2)} />);
    expect(screen.getAllByText("DP-1, DP-2")).toHaveLength(1);
    useLiveWallpaperStore.setState({ displaysByImage: new Map() });
  });

  it("checking checkbox calls addImagesToPlaylist", () => {
    const img = sampleRendererImage(1);
    render(<ImageCard Image={img} />);

    const checkbox = screen.getByRole("checkbox");
    fireEvent.click(checkbox);

    expect(mockAddImagesToPlaylist).toHaveBeenCalledWith([1]);
  });

  it("unchecking checkbox calls removeImagesFromPlaylist", () => {
    mockPlaylistState.playlistImagesSet = new Set([1]);

    const img = sampleRendererImage(1);
    render(<ImageCard Image={img} />);

    const checkbox = screen.getByRole("checkbox");
    expect(checkbox).toBeChecked();

    fireEvent.click(checkbox);
    expect(mockRemoveImagesFromPlaylist).toHaveBeenCalledWith(new Set([1]));
  });

  it("info button calls imageDetailStore.open", () => {
    const img = sampleRendererImage(1);
    render(<ImageCard Image={img} />);

    const infoBtn = screen.getByTitle("Edit details");
    fireEvent.click(infoBtn);

    expect(mockOpenDetail).toHaveBeenCalled();
  });

  it("shows selected overlay when image is in selectedImages", () => {
    mockImagesState.selectedImages = new Set([1]);

    const img = sampleRendererImage(1);
    render(<ImageCard Image={img} />);

    const overlay = screen
      .getByRole("button", {
        name: /Set image_1\.jpg as wallpaper/,
      })
      .querySelector("[data-selected='true']");

    expect(overlay).toBeInTheDocument();
  });

  it.each([
    ["gif", "/a.gif", "", "img", "/a.gif"],
    ["video", "/a.mp4", "", "video", "/a.mp4"],
    ["web", "/pkg/index.html", "/pkg/preview.png", "img", "/tmp/thumbs/1_default.jpg"],
    ["web", "/pkg/index.html", "/pkg/anim.gif", "img", "/pkg/anim.gif"],
    ["web", "/pkg/index.html", "/pkg/clip.mp4", "video", "/pkg/clip.mp4"],
  ])("previews %s media at %s with preview %s", (media_type, path, preview_path, tag, src) => {
    const { container } = render(
      <ImageCard
        Image={{ ...sampleRendererImage(1), media_type, path, preview_path } as rendererImage}
      />,
    );
    expect(container.querySelector(tag)?.getAttribute("src")).toContain(src);
  });
});

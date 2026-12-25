import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PlaylistType } from "../../../../electron/daemon-go-types";

let mockActivePlaylist: {
  playlist_id: number;
  playlist_name: string;
  playlist_type?: "timer" | "manual" | "time_of_day" | "day_of_week";
  monitors: string[];
  current_image_id: number;
  current_index: number;
  total_images: number;
  paused: boolean;
  next_change_at?: string;
  slot_started_at?: string | null;
} | null = null;

const mockImagesMap = new Map<
  number,
  { id: number; name: string; thumbnails: Record<string, string>; path: string }
>();

vi.mock("../../../stores/activePlaylistStore", () => ({
  useActivePlaylistStore: (
    selector: (s: { activePlaylist: typeof mockActivePlaylist }) => unknown,
  ) => selector({ activePlaylist: mockActivePlaylist }),
}));

const mockEditorPlaylist: {
  id: number | undefined;
  configuration: { type: PlaylistType };
} = {
  id: undefined,
  configuration: { type: "timer" },
};

vi.mock("../../../stores/playlist", () => ({
  usePlaylistStore: (selector: (s: { playlist: typeof mockEditorPlaylist }) => unknown) =>
    selector({ playlist: mockEditorPlaylist }),
}));

vi.mock("../../../stores/images", () => ({
  useImagesStore: (selector: (s: { imagesMap: typeof mockImagesMap }) => unknown) =>
    selector({ imagesMap: mockImagesMap }),
}));

vi.mock("../../../utils/utilities", () => ({
  getThumbnailSrc: (image: { name: string }) => `/thumbs/${image.name}`,
}));

import PlaylistController from "../PlaylistController";

beforeEach(() => {
  vi.clearAllMocks();
  mockActivePlaylist = null;
  mockImagesMap.clear();
  mockImagesMap.set(1, { id: 1, name: "sunset.jpg", thumbnails: {}, path: "/images/sunset.jpg" });
  mockEditorPlaylist.id = undefined;
  mockEditorPlaylist.configuration = { type: "timer" };
});

afterEach(() => {
  vi.useRealTimers();
});

function active(over: Partial<NonNullable<typeof mockActivePlaylist>> = {}) {
  return {
    playlist_id: 5,
    playlist_name: "Test",
    monitors: ["HDMI-1"],
    current_image_id: 1,
    current_index: 0,
    total_images: 3,
    paused: false,
    ...over,
  };
}

describe("PlaylistController", () => {
  it("renders nothing when no active playlist", () => {
    const { container } = render(<PlaylistController />);

    expect(container.firstChild).toBeNull();
  });

  it("shows progress bar and elapsed time when next_change_at is set", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T14:00:00.000Z"));

    mockActivePlaylist = active({
      next_change_at: "2026-06-15T14:01:00.000Z",
    });

    render(<PlaylistController />);

    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "0");
    expect(screen.getByText("0:00")).toBeInTheDocument();
    expect(screen.getByText("-1:00")).toBeInTheDocument();
  });

  it("computes elapsed/total from slot_started_at, not render time", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T14:25:00.000Z"));

    // 30 minute interval; slot started 25 minutes ago, so we're ~83% through
    // even though the renderer only just connected.
    mockActivePlaylist = active({
      next_change_at: "2026-06-15T14:30:00.000Z",
      slot_started_at: "2026-06-15T14:00:00.000Z",
    });

    render(<PlaylistController />);

    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "83");
    expect(screen.getByText("25:00")).toBeInTheDocument();
    expect(screen.getByText("-5:00")).toBeInTheDocument();
  });

  it("renders 100%/0 remaining for an overdue slot instead of dashes", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T14:31:00.000Z"));

    mockActivePlaylist = active({
      next_change_at: "2026-06-15T14:30:00.000Z",
      slot_started_at: "2026-06-15T14:00:00.000Z",
    });

    render(<PlaylistController />);

    expect(screen.queryByText("—")).not.toBeInTheDocument();
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "100");
    expect(screen.getByText("30:00")).toBeInTheDocument();
    expect(screen.getByText("-0:00")).toBeInTheDocument();
  });

  it("shows clocks when paused and next_change_at is set (no timer tick)", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T14:00:00.000Z"));

    mockActivePlaylist = active({
      paused: true,
      next_change_at: "2026-06-15T14:02:00.000Z",
    });

    render(<PlaylistController />);

    expect(screen.queryByText("—")).not.toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
    expect(screen.getByText("0:00")).toBeInTheDocument();
    expect(screen.getByText("-2:00")).toBeInTheDocument();
  });

  it("renders playlist name, image name, and monitor badges", () => {
    mockActivePlaylist = active({
      playlist_name: "My Playlist",
    });

    render(<PlaylistController />);

    expect(screen.getByText("My Playlist")).toBeInTheDocument();
    expect(screen.getByAltText("sunset.jpg")).toBeInTheDocument();
  });

  it("hides Previous/Next for time_of_day (from active playlist_type)", () => {
    mockActivePlaylist = active({
      playlist_type: "time_of_day",
    });

    render(<PlaylistController />);

    expect(screen.queryByTitle("Previous")).not.toBeInTheDocument();
    expect(screen.queryByTitle("Next")).not.toBeInTheDocument();
    expect(screen.getByTitle("Pause")).toBeInTheDocument();
  });

  it("hides Previous/Next when editor strip matches active id and is day_of_week", () => {
    mockActivePlaylist = active();
    mockEditorPlaylist.id = 5;
    mockEditorPlaylist.configuration = { type: "day_of_week" };

    render(<PlaylistController />);

    expect(screen.queryByTitle("Previous")).not.toBeInTheDocument();
    expect(screen.queryByTitle("Next")).not.toBeInTheDocument();
  });

  it("Previous button calls goDaemon.previousPlaylistImage", async () => {
    const user = userEvent.setup();
    mockActivePlaylist = active({
      playlist_type: "timer",
    });

    render(<PlaylistController />);

    await user.click(screen.getByTitle("Previous"));
    expect(window.API_RENDERER.goDaemon.previousPlaylistImage).toHaveBeenCalledWith(5);
  });

  it("Next button calls goDaemon.nextPlaylistImage", async () => {
    const user = userEvent.setup();
    mockActivePlaylist = active({
      playlist_type: "timer",
    });

    render(<PlaylistController />);

    await user.click(screen.getByTitle("Next"));
    expect(window.API_RENDERER.goDaemon.nextPlaylistImage).toHaveBeenCalledWith(5);
  });

  it("Pause button calls goDaemon.pausePlaylist when playing", async () => {
    const user = userEvent.setup();
    mockActivePlaylist = active();

    render(<PlaylistController />);

    await user.click(screen.getByTitle("Pause"));
    expect(window.API_RENDERER.goDaemon.pausePlaylist).toHaveBeenCalledWith(5);
  });

  it("Resume button calls goDaemon.resumePlaylist when paused", async () => {
    const user = userEvent.setup();
    mockActivePlaylist = active({
      paused: true,
    });

    render(<PlaylistController />);

    await user.click(screen.getByTitle("Resume"));
    expect(window.API_RENDERER.goDaemon.resumePlaylist).toHaveBeenCalledWith(5);
  });

  it("Stop button calls goDaemon.stopPlaylist", async () => {
    const user = userEvent.setup();
    mockActivePlaylist = active();

    render(<PlaylistController />);

    await user.click(screen.getByTitle("Stop"));
    expect(window.API_RENDERER.goDaemon.stopPlaylist).toHaveBeenCalledWith(5);
  });
});

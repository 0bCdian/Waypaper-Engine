import { beforeEach, describe, expect, it, vi } from "vitest";
import { useActivePlaylistStore } from "../../stores/activePlaylistStore";
import { usePlaylistStore } from "../../stores/playlist";
import { useToastStore } from "../../stores/toastStore";
import type { ActivePlaylistInstance, Playlist } from "../../../electron/daemon-go-types";
import { applyToSelectedMonitors, playFromImage } from "../applyWallpaper";
import { useMonitorStore } from "../../stores/monitors";

const daemon = () => vi.mocked(window.API_RENDERER.goDaemon);

describe("playFromImage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useToastStore.setState({ toasts: [] });
    usePlaylistStore.setState((s) => ({
      playlist: {
        ...s.playlist,
        id: 7,
        configuration: { ...s.playlist.configuration, type: "timer" },
      },
    }));
    useActivePlaylistStore.setState({
      activePlaylist: { playlist_id: 7 } as ActivePlaylistInstance,
    });
    daemon().getPlaylist.mockResolvedValue({ images: [{ image_id: 1 }] } as Playlist);
    daemon().setWallpaper.mockResolvedValue(undefined as never);
    daemon().jumpToPlaylistImage.mockResolvedValue(undefined);
  });

  it("jumps to a saved image", async () => {
    await playFromImage(1);
    expect(daemon().jumpToPlaylistImage).toHaveBeenCalledWith(7, 1);
    expect(daemon().setWallpaper).not.toHaveBeenCalled();
  });

  it("sets an unsaved image as the wallpaper", async () => {
    await playFromImage(2);
    expect(daemon().jumpToPlaylistImage).not.toHaveBeenCalled();
    expect(daemon().setWallpaper).toHaveBeenCalledOnce();
  });

  it("reports a failed jump instead of setting the wallpaper", async () => {
    daemon().jumpToPlaylistImage.mockRejectedValue(new Error("offline"));
    await playFromImage(1);
    expect(daemon().setWallpaper).not.toHaveBeenCalled();
    expect(useToastStore.getState().toasts).toHaveLength(1);
  });
});

describe("applyToSelectedMonitors", () => {
  it("sets the wallpaper on exactly the selected monitors", () => {
    useMonitorStore.setState({
      monitorSelection: { selectedMonitors: ["A", "B"], mode: "clone" },
    });
    daemon().setWallpaper.mockResolvedValue(undefined as never);

    applyToSelectedMonitors(3);

    expect(daemon().setWallpaper).toHaveBeenLastCalledWith(3, undefined, "clone", ["A", "B"]);
  });
});

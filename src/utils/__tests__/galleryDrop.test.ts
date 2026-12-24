import { describe, expect, it, vi } from "vitest";
import { useFoldersStore } from "../../stores/foldersStore";
import { useToastStore } from "../../stores/toastStore";
import openImagesStore from "../../stores/openImagesStore";
import { collectDroppedPaths, downloadAndImportUrls, importMediaDrop } from "../galleryDrop";

const daemon = () => vi.mocked(window.API_RENDERER.goDaemon);

describe("dropping files into the gallery", () => {
  it("imports dropped files and URLs into the open folder", async () => {
    useFoldersStore.setState({ currentFolderId: 4 });
    window.API_RENDERER.downloadUrl = vi.fn().mockResolvedValue("/tmp/b.png");

    await importMediaDrop(["/a.png"], [], []);
    await downloadAndImportUrls(["https://example.com/b.png"]);

    expect(daemon().importImages).toHaveBeenNthCalledWith(1, ["/a.png"], 4);
    expect(daemon().importImages).toHaveBeenNthCalledWith(2, ["/tmp/b.png"], 4);
  });

  it("says so when a dropped file can't be imported", async () => {
    window.API_RENDERER.getPathForFile = () => "/pics/logo.svg";
    vi.mocked(window.API_RENDERER.scanDirectory).mockRejectedValue(new Error("not a directory"));
    const { mediaPaths, otherPaths } = collectDroppedPaths({
      dataTransfer: { files: [{}], getData: () => "" },
    } as unknown as React.DragEvent);
    expect(mediaPaths).toEqual([]);

    await openImagesStore.getState().importDroppedDirectory(otherPaths[0]!);

    expect(useToastStore.getState().toasts.map((t) => t.message)).toEqual([
      "Can't import logo.svg",
    ]);
  });
});

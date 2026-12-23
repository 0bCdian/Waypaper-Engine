import { beforeEach, describe, expect, it, vi } from "vitest";
import { useFoldersStore } from "../../stores/foldersStore";
import { useImagesStore } from "../../stores/images";
import { usePlaylistStore } from "../../stores/playlist";
import { buildGalleryMenuItems, buildImageMenuItems } from "../contextMenuItems";

const image = { id: 1, name: "a.png", path: "/a.png", media_type: "image" } as never;
const onSet = vi.fn();
const onRename = vi.fn();

const labels = (items: ReturnType<typeof buildImageMenuItems>) =>
  items.flatMap((i) => (i.type === "separator" ? [] : [i.label]));

const imageMenu = () => buildImageMenuItems(image, [], onSet, onRename);

beforeEach(() => {
  vi.clearAllMocks();
  useImagesStore.setState({ selectedImages: new Set([1]) });
  useFoldersStore.setState({ selectedFolderIds: new Set() });
  usePlaylistStore.getState().clearPlaylist();
});

describe("context menus", () => {
  it("wires Set as wallpaper and Rename for a single image", () => {
    for (const item of imageMenu()) {
      if (item.type === "action" && ["Set as wallpaper", "Rename"].includes(item.label)) {
        item.onClick();
      }
    }
    expect(onSet).toHaveBeenCalledOnce();
    expect(onRename).toHaveBeenCalledOnce();
  });

  it("offers only the playlist action that applies", () => {
    expect(labels(imageMenu())).toContain("Add to playlist");
    usePlaylistStore.getState().addImagesToPlaylist([1]);
    expect(labels(imageMenu())).toContain("Remove from playlist");
    expect(labels(imageMenu())).not.toContain("Add to playlist");
  });

  it("acts on the whole selection when several items are selected", () => {
    useImagesStore.setState({ selectedImages: new Set([1, 2]) });
    expect(labels(imageMenu())).toContain("Delete 2 images");
    expect(labels(imageMenu())).not.toContain("Rename");
    useFoldersStore.setState({ selectedFolderIds: new Set([5]) });
    expect(labels(buildGalleryMenuItems())).toContain("Delete 3 items");
  });
});

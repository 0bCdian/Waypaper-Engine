import { beforeEach, expect, it, vi } from "vitest";
import { buildGalleryMenuItems } from "../contextMenuItems";
import { useFoldersStore } from "../../stores/foldersStore";
import { useImagesStore } from "../../stores/images";
import { useToastStore } from "../../stores/toastStore";

const clickNewFolder = async () => {
  const item = buildGalleryMenuItems(0).find(
    (i) => i.type === "action" && i.label === "New folder",
  );
  if (item?.type === "action") await item.onClick();
};

const createFolder = vi.fn();
const fetchPage = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  useFoldersStore.setState({ createFolder, createdFolderId: null, renamingFolderId: null });
  useImagesStore.setState({ fetchPage, currentPage: 2 });
});

it("brings the new folder into view, ready to be named", async () => {
  createFolder.mockResolvedValue({ id: 9, name: "New folder" });
  await clickNewFolder();
  expect(useFoldersStore.getState()).toMatchObject({ createdFolderId: 9, renamingFolderId: 9 });
  expect(fetchPage).toHaveBeenCalledWith(1);
});

it("reports a failure", async () => {
  createFolder.mockRejectedValue(new Error("nope"));
  const addToast = vi.fn();
  useToastStore.setState({ addToast });
  await clickNewFolder();
  expect(addToast).toHaveBeenCalledWith("Failed to create folder", "error");
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { createMockAPI } from "../../test/mocks/apiRenderer";
import { sampleFolder } from "../../test/mocks/fixtures";
import FolderCard from "../FolderCard";
import { useFoldersStore } from "../../stores/foldersStore";
import { useContextMenuStore } from "../../stores/contextMenuStore";

vi.mock("@dnd-kit/react", () => ({
  useDraggable: () => ({ ref: vi.fn(), isDragging: false }),
  useDroppable: () => ({ ref: vi.fn(), isDropTarget: false }),
}));

Object.defineProperty(window, "API_RENDERER", { value: createMockAPI(), configurable: true });

const selected = () => [...useFoldersStore.getState().selectedFolderIds];
const menuLabels = () =>
  useContextMenuStore.getState().items.flatMap((i) => (i.type === "separator" ? [] : i.label));

beforeEach(() => {
  useFoldersStore.setState({ currentFolderId: null, selectedFolderIds: new Set() });
  render(
    <>
      <FolderCard folder={sampleFolder(1, "Alpha")} />
      <FolderCard folder={sampleFolder(2, "Beta")} />
    </>,
  );
});

describe("FolderCard", () => {
  it("opens on click", () => {
    fireEvent.click(screen.getByText("Alpha"));
    expect(useFoldersStore.getState().currentFolderId).toBe(1);
  });

  it("selects with ctrl instead of opening", () => {
    fireEvent.click(screen.getByText("Alpha"), { ctrlKey: true });
    fireEvent.click(screen.getByText("Beta"), { ctrlKey: true });
    expect(selected()).toEqual([1, 2]);
    expect(useFoldersStore.getState().currentFolderId).toBeNull();
    fireEvent.click(screen.getByText("Alpha"), { ctrlKey: true });
    expect(selected()).toEqual([2]);
  });

  it("offers actions for the whole selection on right-click", () => {
    fireEvent.contextMenu(screen.getByText("Alpha"));
    expect(menuLabels()).toContain("Rename folder");

    useFoldersStore.setState({ selectedFolderIds: new Set([1, 2]) });
    fireEvent.contextMenu(screen.getByText("Alpha"));
    expect(menuLabels()).toContain("Delete 2 selected items");
    expect(menuLabels()).not.toContain("Rename folder");
  });
});

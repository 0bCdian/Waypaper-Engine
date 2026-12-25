import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createMockAPI } from "../../../test/mocks/apiRenderer";
import { sampleFolder } from "../../../test/mocks/fixtures";
import Breadcrumbs from "../Breadcrumbs";
import { useFoldersStore } from "../../../stores/foldersStore";
import { useImagesStore } from "../../../stores/images";
import { useContextMenuStore } from "../../../stores/contextMenuStore";

vi.mock("@dnd-kit/react", () => ({
  useDroppable: () => ({ ref: { current: null }, isDropTarget: false }),
  useDraggable: () => ({ ref: vi.fn(), isDragging: false }),
}));

Object.defineProperty(window, "API_RENDERER", { value: createMockAPI(), configurable: true });

const path = ["Photos", "Japan", "Kyoto", "Mornings"].map((name, i) => sampleFolder(i + 1, name));
const currentId = () => useFoldersStore.getState().currentFolderId;

beforeEach(() => {
  useFoldersStore.setState({
    currentFolderId: null,
    breadcrumbPath: [],
    folders: [],
    backSpots: [],
    forwardSpots: [],
  });
  useImagesStore.setState({ currentPage: 1 });
});

describe("Breadcrumbs", () => {
  it("shows the current folder as the title and folds distant ancestors away", () => {
    useFoldersStore.setState({ currentFolderId: 4, breadcrumbPath: path });
    render(<Breadcrumbs />);

    expect(screen.getByRole("heading")).toHaveTextContent("Mornings");
    expect(screen.getByText("Kyoto")).toBeInTheDocument();
    expect(screen.queryByText("Photos")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("More folders"));
    expect(useContextMenuStore.getState().items).toMatchObject([
      { label: "Photos" },
      { label: "Japan" },
    ]);
  });

  it("goes back to the page it left, then forward again", () => {
    useImagesStore.setState({ currentPage: 3 });
    render(<Breadcrumbs />);
    expect(screen.getByLabelText("Back")).toBeDisabled();

    fireEvent.keyDown(window, { key: "Backspace" });
    expect(currentId()).toBeNull();

    act(() => useFoldersStore.setState({ currentFolderId: 4, breadcrumbPath: path }));
    fireEvent.click(screen.getByText("Kyoto"));
    expect(currentId()).toBe(3);
    expect(useImagesStore.getState().currentPage).toBe(1);

    fireEvent.keyDown(window, { key: "ArrowLeft", altKey: true });
    expect(currentId()).toBe(4);
    expect(useImagesStore.getState().currentPage).toBe(3);

    fireEvent.mouseUp(window, { button: 4 });
    expect(currentId()).toBe(3);
  });
});

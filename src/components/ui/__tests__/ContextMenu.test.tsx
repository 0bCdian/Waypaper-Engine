import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useContextMenuStore, type MenuItem } from "../../../stores/contextMenuStore";

import ContextMenu from "../ContextMenu";

beforeEach(() => {
  vi.clearAllMocks();
  useContextMenuStore.setState({
    isOpen: false,
    position: { x: 0, y: 0 },
    items: [],
  });
});

function openMenuWith(items: MenuItem[], position = { x: 100, y: 100 }) {
  useContextMenuStore.setState({ isOpen: true, position, items });
}

describe("ContextMenu", () => {
  it("renders nothing when isOpen is false", () => {
    const { container } = render(<ContextMenu />);
    expect(container.innerHTML).toBe("");
  });

  it("renders menu items when open", () => {
    const items: MenuItem[] = [
      { type: "action", label: "Copy", onClick: vi.fn() },
      { type: "action", label: "Delete", onClick: vi.fn(), danger: true },
    ];

    openMenuWith(items);
    render(<ContextMenu />);

    expect(screen.getByText("Copy")).toBeInTheDocument();
    expect(screen.getByText("Delete")).toBeInTheDocument();
  });

  it("clicking an action item calls onClick and closes menu", async () => {
    const user = userEvent.setup();
    const handleClick = vi.fn();
    const items: MenuItem[] = [{ type: "action", label: "Rename", onClick: handleClick }];

    openMenuWith(items);
    render(<ContextMenu />);

    await user.click(screen.getByText("Rename"));

    expect(handleClick).toHaveBeenCalledOnce();
    expect(useContextMenuStore.getState().isOpen).toBe(false);
  });

  it("primary pointer down outside closes menu", () => {
    const items: MenuItem[] = [{ type: "action", label: "Open", onClick: vi.fn() }];

    openMenuWith(items);
    render(<ContextMenu />);

    expect(screen.getByText("Open")).toBeInTheDocument();

    act(() => {
      document.body.dispatchEvent(
        new MouseEvent("mousedown", {
          bubbles: true,
          cancelable: true,
          button: 0,
          clientX: 0,
          clientY: 0,
        }),
      );
    });

    expect(useContextMenuStore.getState().isOpen).toBe(false);
  });

  it("Escape key closes menu", async () => {
    const items: MenuItem[] = [{ type: "action", label: "Open", onClick: vi.fn() }];

    openMenuWith(items);
    render(<ContextMenu />);

    expect(screen.getByText("Open")).toBeInTheDocument();

    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });

    expect(useContextMenuStore.getState().isOpen).toBe(false);
  });

  it("disabled items are not clickable", async () => {
    const user = userEvent.setup();
    const handleClick = vi.fn();
    const items: MenuItem[] = [
      { type: "action", label: "Locked", onClick: handleClick, disabled: true },
    ];

    openMenuWith(items);
    render(<ContextMenu />);

    const button = screen.getByText("Locked").closest("button")!;
    expect(button).toBeDisabled();

    await user.click(button);
    expect(handleClick).not.toHaveBeenCalled();
  });

  it("opens a submenu and picks an item with the keyboard", async () => {
    const user = userEvent.setup();
    const pick = vi.fn();
    const behind = vi.fn();
    Element.prototype.scrollIntoView = vi.fn();
    document.body.addEventListener("keydown", behind);
    render(<ContextMenu />);
    act(() =>
      openMenuWith([
        { type: "action", label: "First", onClick: vi.fn() },
        {
          type: "submenu",
          label: "More",
          children: [
            { type: "action", label: "One", onClick: vi.fn() },
            { type: "action", label: "Two", onClick: pick },
          ],
        },
      ]),
    );

    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowRight}{ArrowDown}{Enter}");

    expect(pick).toHaveBeenCalledOnce();
    expect(behind).not.toHaveBeenCalled();
    expect(useContextMenuStore.getState().isOpen).toBe(false);
    document.body.removeEventListener("keydown", behind);
  });
});

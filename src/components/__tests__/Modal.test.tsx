import React from "react";
import { describe, it, expect, vi, beforeAll } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Modal, { type ModalHandle } from "../Modal";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = vi.fn();
  HTMLDialogElement.prototype.close = vi.fn();
});

describe("Modal", () => {
  it("renders children inside the dialog", () => {
    render(
      <Modal title="Title">
        <p>Modal content</p>
      </Modal>,
    );

    expect(screen.getByText("Modal content")).toBeInTheDocument();
  });

  it("showModal calls dialog.showModal", () => {
    const ref = React.createRef<ModalHandle>();
    render(
      <Modal title="Title" ref={ref}>
        <p>Content</p>
      </Modal>,
    );

    ref.current?.showModal();
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalled();
  });

  it("close calls dialog.close", () => {
    const ref = React.createRef<ModalHandle>();
    render(
      <Modal title="Title" ref={ref}>
        <p>Content</p>
      </Modal>,
    );

    ref.current?.close();
    expect(HTMLDialogElement.prototype.close).toHaveBeenCalled();
  });

  it("fires onClose callback when close button is clicked", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <Modal title="Title" onClose={onClose}>
        <p>Content</p>
      </Modal>,
    );

    await user.click(screen.getByLabelText("Close", { selector: "button" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("fires onClose when dismissed with Escape", () => {
    const onClose = vi.fn();
    render(
      <Modal title="Title" onClose={onClose}>
        <p>Content</p>
      </Modal>,
    );
    fireEvent(document.querySelector("dialog")!, new Event("cancel"));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useSettingsModalStore } from "@/stores/settingsModalStore";
import { useSettingsStore } from "@/stores/settingsStore";

vi.mock("../sections/AppSettingsSection", () => ({ AppSettingsSection: () => null }));

import { SettingsModal } from "../SettingsModal";

const isOpen = () => useSettingsModalStore.getState().open;

describe("SettingsModal", () => {
  beforeEach(async () => {
    localStorage.clear();
    useSettingsStore.getState().clearSearch();
    useSettingsModalStore.setState({ open: false });
    render(
      <>
        <button type="button" onClick={() => useSettingsModalStore.getState().openModal()}>
          Open
        </button>
        <SettingsModal />
      </>,
    );
    await userEvent.click(screen.getByText("Open"));
  });

  it("takes focus on open and gives it back on close", async () => {
    expect(screen.getByRole("dialog", { name: "Settings" })).toContainElement(
      document.activeElement as HTMLElement,
    );
    await userEvent.keyboard("{Escape}");
    expect(isOpen()).toBe(false);
    expect(screen.getByText("Open")).toHaveFocus();
  });

  it("Escape clears the search before it closes Settings", async () => {
    await userEvent.type(screen.getByPlaceholderText("Search settings..."), "zzz{Escape}");
    expect(isOpen()).toBe(true);
    expect(useSettingsStore.getState().searchTerm).toBe("");
    await userEvent.keyboard("{Escape}");
    expect(isOpen()).toBe(false);
  });

  it("Escape leaves Settings open while a dialog is on top", async () => {
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    document.body.append(dialog);
    await userEvent.keyboard("{Escape}");
    dialog.remove();
    expect(isOpen()).toBe(true);
    act(() => useSettingsModalStore.getState().closeModal());
  });
});

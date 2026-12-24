import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { useSettingsStore } from "@/stores/settingsStore";

vi.mock("../InlineThemeSelector", () => ({
  InlineThemeSelector: () => <button type="button">Dracula</button>,
}));

import { SettingsTabs } from "../SettingsTabs";

async function search(term: string) {
  await userEvent.type(screen.getByPlaceholderText("Search settings"), term);
}

describe("settings search", () => {
  const scrolledTo = vi.fn();

  beforeEach(async () => {
    localStorage.clear();
    scrolledTo.mockReset();
    Element.prototype.scrollIntoView = function () {
      scrolledTo(this.textContent);
    };
    Element.prototype.animate = vi.fn();
    vi.mocked(window.API_RENDERER.goDaemon.getBackends).mockResolvedValue([
      { name: "wal-qt", available: true },
    ] as never);
    await useSettingsStore.getState().loadConfig();
    render(<SettingsTabs isModal />, { wrapper: ThemeProvider });
  });

  it("changes section only once a result is chosen, then goes to its row", async () => {
    await search("max backups");
    expect(screen.getByRole("heading", { name: "General" })).toBeInTheDocument();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("group", { name: "Log Max Backups" })).toContainElement(
      document.activeElement as HTMLElement,
    );
    expect(scrolledTo).toHaveBeenCalledWith(expect.stringContaining("Log Max Backups"));
  });

  it("opens the collapsed setting it points to", async () => {
    expect(screen.queryByText("Dracula")).not.toBeInTheDocument();
    await search("application theme{Enter}");
    expect(screen.getByText("Dracula")).toBeInTheDocument();
  });

  it("opens the backend tab that holds the setting", async () => {
    await search("wave frequency{Enter}");
    expect(await screen.findByRole("group", { name: "Wave frequency" })).toBeInTheDocument();
  });
});

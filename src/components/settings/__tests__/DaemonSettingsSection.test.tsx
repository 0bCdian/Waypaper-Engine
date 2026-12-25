import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const save = vi.hoisted(() => vi.fn());
vi.mock("@/stores/settingsStore", () => ({
  useSettingsStore: (sel: (s: unknown) => unknown) =>
    sel({
      config: { daemon: { images_dir: "/a", log_max_backups: 3 } },
      saveConfigSection: save,
      errors: [],
    }),
}));
vi.mock("../DaemonStatusComponent", () => ({ DaemonStatusComponent: () => null }));

import { DaemonSettingsSection } from "../sections/DaemonSettingsSection";

function field(name: string) {
  const group = screen.getByRole("group", { name });
  return group.querySelector("input")!;
}

describe("Daemon settings fields", () => {
  beforeEach(() => {
    save.mockReset();
    render(<DaemonSettingsSection />);
  });

  it("saves a path once, on Enter", async () => {
    await userEvent.type(field("Images Directory"), "bc");
    expect(save).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    expect(save.mock.calls).toEqual([["daemon", { images_dir: "/abc" }]]);
  });

  it("Escape discards the edit", async () => {
    const input = field("Images Directory");
    await userEvent.type(input, "bc{Escape}");
    expect(input).toHaveValue("/a");
    await userEvent.tab();
    expect(save).not.toHaveBeenCalled();
  });

  it.each(["", "99", "2.5"])("puts the old number back instead of saving %j", async (value) => {
    const input = field("Log Max Backups");
    await userEvent.clear(input);
    if (value) await userEvent.type(input, value);
    await userEvent.tab();
    expect(save).not.toHaveBeenCalled();
    expect(input).toHaveValue(3);
  });
});

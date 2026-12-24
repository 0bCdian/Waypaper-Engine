import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const client = vi.hoisted(() => ({
  createPlaylist: vi.fn().mockResolvedValue({ id: 2 }),
  updatePlaylist: vi.fn(),
  startPlaylist: vi.fn().mockResolvedValue(undefined),
  getActivePlaylists: vi.fn().mockResolvedValue([]),
  updateConfig: vi.fn(),
  on: vi.fn(() => () => {}),
}));
vi.mock("@/client/index", () => ({ daemonClient: client }));

vi.mock("../../ui/Modal", () => ({
  default: function Modal({
    children,
    ref,
  }: React.PropsWithChildren<{ ref?: React.Ref<unknown> }>) {
    React.useImperativeHandle(ref, () => ({ showModal: vi.fn(), close: vi.fn() }));
    return <div>{children}</div>;
  },
}));

import SavePlaylistModal from "../SavePlaylistModal";
import { usePlaylistStore } from "../../../stores/playlist";
import { useMonitorStore } from "../../../stores/monitors";

describe("SavePlaylistModal", () => {
  beforeEach(() => {
    useMonitorStore.setState({
      monitorSelection: { selectedMonitors: ["A"], mode: "individual" },
    });
    usePlaylistStore.getState().setPlaylist({
      id: 1,
      name: "Mornings",
      configuration: { type: "timer", interval: 300, always_start_on_first_image: false },
      images: [
        { image_id: 1, time: null },
        { image_id: 2, time: null },
      ],
    });
  });

  it("saves a copy under a different name and starts it", async () => {
    const user = userEvent.setup();
    render(<SavePlaylistModal currentPlaylistName="Mornings" onPlaylistChanged={vi.fn()} />);
    const saveAsNew = screen.getByRole("button", { name: "Save as new" });
    expect(saveAsNew).toBeDisabled();

    await user.type(screen.getByRole("textbox"), " 2");
    await user.click(saveAsNew);

    await vi.waitFor(() => expect(client.startPlaylist).toHaveBeenCalledWith(2, ["A"], false));
    expect(client.createPlaylist).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Mornings 2" }),
    );
    expect(client.updatePlaylist).not.toHaveBeenCalled();
    expect(usePlaylistStore.getState().playlist).toMatchObject({ id: 2, name: "Mornings 2" });
  });
});

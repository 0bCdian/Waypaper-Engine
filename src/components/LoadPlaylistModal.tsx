import { useRef, useState, useEffect } from "react";
import { usePlaylistStore } from "../stores/playlist";
import { useImagesStore } from "../stores/images";
import { useShallow } from "zustand/react/shallow";
import { useForm, useStore } from "@tanstack/react-form";
import { useMonitorStore } from "../stores/monitors";
import type { Playlist } from "../../electron/daemon-go-types";
import Modal, { type ModalHandle } from "./Modal";
import { useModalStore } from "../stores/modalStore";
import { confirmDialog } from "./ConfirmDialog";
import { logger } from "../utils/logger";
import { daemonClient } from "@/client";

interface Props {
  playlistsInDB: Playlist[];
  currentPlaylistName: string;
  onPlaylistChanged: () => void;
}

type LoadPlaylistResult =
  | { ok: true; playlist: import("../types/rendererTypes").rendererPlaylist }
  | { ok: false; message: string };

async function loadAndStartPlaylist(
  playlistId: number,
  monitors: string[],
  extend: boolean,
): Promise<LoadPlaylistResult> {
  try {
    const fullPlaylist = await daemonClient.getPlaylist(playlistId);
    await daemonClient.startPlaylist(fullPlaylist.id, monitors, extend);
    return {
      ok: true,
      playlist: {
        id: fullPlaylist.id,
        name: fullPlaylist.name,
        configuration: fullPlaylist.configuration,
        images: fullPlaylist.images,
      },
    };
  } catch (err) {
    logger.error("Failed to load playlist:", err);
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Unknown error",
    };
  }
}

const LoadPlaylistModal = ({ playlistsInDB, onPlaylistChanged, currentPlaylistName }: Props) => {
  const { clearPlaylist, setPlaylist } = usePlaylistStore(
    useShallow((s) => ({
      clearPlaylist: s.clearPlaylist,
      setPlaylist: s.setPlaylist,
    })),
  );
  const [error, setError] = useState("");
  const monitorSelection = useMonitorStore((s) => s.monitorSelection);
  const modalRef = useRef<ModalHandle>(null);

  const form = useForm({
    defaultValues: {
      selectPlaylist: playlistsInDB[0] ? String(playlistsInDB[0].id) : "",
    },
    onSubmit: async ({ value }) => {
      const selectedId = Number(value.selectPlaylist);
      const selectedPlaylist = playlistsInDB.find((p) => p.id === selectedId);

      if (selectedPlaylist === undefined) {
        setError("Please select a valid playlist");
        setTimeout(() => setError(""), 3000);
        return;
      }

      if (monitorSelection.selectedMonitors.length < 1) {
        setError("Select at least one display before loading a playlist");
        setTimeout(() => setError(""), 3000);
        return;
      }

      const result = await loadAndStartPlaylist(
        selectedPlaylist.id,
        monitorSelection.selectedMonitors,
        monitorSelection.mode === "extend",
      );
      if (result.ok) {
        clearPlaylist();
        setPlaylist(result.playlist);
        void useImagesStore
          .getState()
          .fetchMissingImages(result.playlist.images.map((img) => img.image_id));
        closeModal();
      } else {
        setError(`Failed to load playlist: ${result.message}`);
        setTimeout(() => setError(""), 5000);
      }
    },
  });

  const currentSelection = useStore(form.store, (s) => s.values.selectPlaylist);

  useEffect(() => {
    if (modalRef.current) {
      useModalStore.getState().register("LoadPlaylistModal", modalRef.current);
    }
    return () => useModalStore.getState().unregister("LoadPlaylistModal");
  }, []);

  const closeModal = () => {
    modalRef.current?.close();
  };

  return (
    <Modal id="LoadPlaylistModal" ref={modalRef} title="Load playlist">
      {error.length > 0 && (
        <div role="alert" className="alert alert-error m-0 shadow-none">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="size-6 shrink-0 stroke-current"
            fill="none"
            viewBox="0 0 24 24"
            aria-hidden
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <span className="text-sm">{error}</span>
        </div>
      )}

      {playlistsInDB && playlistsInDB.length === 0 && (
        <section className="flex flex-col gap-3">
          <p>No playlists in the library</p>
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => {
              onPlaylistChanged();
            }}
          >
            Refresh playlists
          </button>
        </section>
      )}

      {playlistsInDB && playlistsInDB.length > 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
          className="form-control flex flex-col gap-5"
        >
          <div className="flex gap-2">
            <form.Field name="selectPlaylist">
              {(field) => (
                <select
                  id="selectPlaylist"
                  aria-label="Playlist"
                  className="select select-bordered min-w-0 flex-1"
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                >
                  <option value="" disabled>
                    Choose a playlist…
                  </option>
                  {playlistsInDB.map((playlist) => (
                    <option key={playlist.id} value={String(playlist.id)}>
                      {playlist.name}
                    </option>
                  ))}
                </select>
              )}
            </form.Field>
            <button
              type="button"
              className="btn btn-error shrink-0"
              onClick={async () => {
                const currentId = Number(currentSelection);
                if (!currentSelection || Number.isNaN(currentId)) {
                  setError("Please select a playlist to delete");
                  return;
                }

                const playlistToDelete = playlistsInDB.find((p) => p.id === currentId);
                if (!playlistToDelete) return;

                const shouldDelete = await confirmDialog({
                  title: "Delete playlist",
                  message: `Are you sure you want to delete "${playlistToDelete.name}"? This action cannot be undone.`,
                  confirmLabel: "Delete",
                  cancelLabel: "Cancel",
                  danger: true,
                });
                if (shouldDelete) {
                  try {
                    await daemonClient.stopPlaylist(playlistToDelete.id).catch(() => {});
                    await daemonClient.deletePlaylist(playlistToDelete.id);
                    onPlaylistChanged();
                    setError("");

                    if (currentPlaylistName !== "") {
                      clearPlaylist();
                    }
                  } catch (deleteErr) {
                    logger.error("Failed to delete playlist:", deleteErr);
                    setError(
                      `Failed to delete playlist: ${deleteErr instanceof Error ? deleteErr.message : "Unknown error"}`,
                    );
                  }
                }
              }}
            >
              Delete
            </button>
          </div>

          <div className="modal-action">
            <button type="button" className="btn btn-ghost" onClick={closeModal}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Load
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
};

export default LoadPlaylistModal;

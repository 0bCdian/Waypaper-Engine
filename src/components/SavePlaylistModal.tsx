import { useEffect, useRef, useState } from "react";
import { useForm } from "@tanstack/react-form";
import { usePlaylistStore } from "../stores/playlist";
import { useShallow } from "zustand/react/shallow";
import { useMonitorStore } from "../stores/monitors";
import type { ActivePlaylistInstance, PlaylistImage } from "../../electron/daemon-go-types";
import Modal, { type ModalHandle } from "./Modal";
import { useModalStore } from "../stores/modalStore";
import { logger } from "../utils/logger";
import { shouldSkipPlaylistStartAfterUpdate } from "../utils/skipStartAfterPlaylistSave";
import { useActivePlaylistStore } from "../stores/activePlaylistStore";
import { daemonClient } from "@/client";

interface Props {
  currentPlaylistName: string;
  onPlaylistChanged: () => void;
}

const SavePlaylistModal = ({ currentPlaylistName, onPlaylistChanged }: Props) => {
  const { readPlaylist, setPlaylist, savedId } = usePlaylistStore(
    useShallow((s) => ({
      readPlaylist: s.readPlaylist,
      setPlaylist: s.setPlaylist,
      savedId: s.playlist.id,
    })),
  );
  const [error, showError] = useState({ state: false, message: "" });
  const monitorSelection = useMonitorStore((s) => s.monitorSelection);
  const modalRef = useRef<ModalHandle>(null);

  const checkDuplicateTimes = (images: PlaylistImage[]) => {
    let duplicatesExist = false;
    let lastTime = -1;
    for (const { time } of images) {
      if (time != null && time === lastTime) {
        duplicatesExist = true;
      } else if (time != null) {
        lastTime = time;
      }
    }
    return duplicatesExist;
  };

  const form = useForm({
    defaultValues: { playlistName: "" },
    onSubmitMeta: { asNew: false },
    onSubmit: async ({ value, meta }) => {
      if (monitorSelection.selectedMonitors.length === 0) {
        showError({
          state: true,
          message: "Select at least one display before saving a playlist.",
        });
        return;
      }
      const playlist = readPlaylist();
      const updatedId = meta.asNew ? undefined : playlist.id;
      if (playlist.configuration.type === "time_of_day") {
        if (checkDuplicateTimes(playlist.images)) {
          showError({
            state: true,
            message: "There are duplicate times in images, check them before resubmitting.",
          });
          return;
        } else {
          showError({ state: false, message: "" });
        }
      }
      const extend = monitorSelection.mode === "extend";
      try {
        let savedId: number;
        let activeAfterSave: ActivePlaylistInstance[] | undefined;

        if (updatedId) {
          await daemonClient.updatePlaylist(updatedId, {
            name: value.playlistName,
            images: playlist.images,
            configuration: playlist.configuration,
          });
          savedId = updatedId;
          // PATCH reconcile updates current_index/current_image_id — refresh UI immediately.
          activeAfterSave = await daemonClient.getActivePlaylists();
          const refreshed = activeAfterSave.find((ap) => ap.playlist_id === savedId);
          if (refreshed) {
            useActivePlaylistStore.getState().setActivePlaylist(refreshed);
          }
        } else {
          const created = await daemonClient.createPlaylist({
            name: value.playlistName,
            images: playlist.images,
            configuration: playlist.configuration,
          });
          savedId = created.id;
        }
        setPlaylist({ ...playlist, id: savedId, name: value.playlistName });

        if (monitorSelection.selectedMonitors.length > 0) {
          let skipStart = false;
          if (updatedId) {
            if (activeAfterSave === undefined) {
              activeAfterSave = await daemonClient.getActivePlaylists();
            }
            skipStart = shouldSkipPlaylistStartAfterUpdate({
              savedId,
              playlistType: playlist.configuration.type,
              activePlaylists: activeAfterSave ?? [],
              selectedMonitors: monitorSelection.selectedMonitors,
              extend,
            });
          }
          if (!skipStart) {
            try {
              await daemonClient.startPlaylist(savedId, monitorSelection.selectedMonitors, extend);
            } catch (startErr) {
              logger.error("Failed to start playlist:", startErr);
            }
          }
        }

        onPlaylistChanged();
        modalRef.current?.close();
      } catch (err) {
        logger.error("Failed to save playlist:", err);
        let errorDetail = "Unknown error";
        if (err instanceof Error) errorDetail = err.message;
        showError({
          state: true,
          message: `Failed to save playlist: ${errorDetail}`,
        });
      }
    },
  });

  useEffect(() => {
    if (modalRef.current) {
      useModalStore.getState().register("savePlaylistModal", modalRef.current);
    }
    return () => useModalStore.getState().unregister("savePlaylistModal");
  }, []);

  useEffect(() => {
    form.setFieldValue("playlistName", currentPlaylistName);
  }, [currentPlaylistName, form]);
  const formBody = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void form.handleSubmit();
      }}
      className="flex flex-col gap-5"
    >
      <form.Field name="playlistName">
        {(field) => (
          <input
            type="text"
            id="playlistName"
            name={field.name}
            value={field.state.value}
            onChange={(e) => field.handleChange(e.target.value)}
            onBlur={field.handleBlur}
            required
            draggable={false}
            className="input input-bordered w-full"
            placeholder="Playlist name"
            aria-label="Playlist name"
          />
        )}
      </form.Field>
      {error.state && (
        <p role="alert" className="text-sm text-error">
          {error.message}
        </p>
      )}
      <div className="modal-action">
        <button type="button" className="btn btn-ghost" onClick={() => modalRef.current?.close()}>
          Cancel
        </button>
        {savedId && (
          <form.Subscribe selector={(s) => s.values.playlistName.trim()}>
            {(name) => (
              <button
                type="button"
                className="btn"
                disabled={name === "" || name === currentPlaylistName.trim()}
                onClick={() => void form.handleSubmit({ asNew: true })}
              >
                Save as new
              </button>
            )}
          </form.Subscribe>
        )}
        <button type="submit" className="btn btn-primary">
          Save
        </button>
      </div>
    </form>
  );

  return (
    <Modal id="savePlaylistModal" ref={modalRef} title="Save playlist">
      {formBody}
    </Modal>
  );
};

export default SavePlaylistModal;

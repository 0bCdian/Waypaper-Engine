import { useEffect, useRef, useState } from "react";
import { useMonitorStore, type MonitorSelection } from "../stores/monitors";
import { useShallow } from "zustand/react/shallow";
import { MonitorComponent } from "./Monitor";
import { fitMonitorLayout } from "../utils/utilities";
import type { MonitorMode } from "../../electron/daemon-go-types";
import { useModalStore } from "../stores/modalStore";
import Modal, { type ModalHandle } from "./Modal";
import { cn } from "../utils/cn";
import { daemonClient } from "@/client";
import { useLiveWallpapers } from "../hooks/useLiveWallpapers";

const getPreviewBox = () => ({
  width: Math.min(window.innerWidth * 0.7, 920),
  height: Math.min(window.innerHeight * 0.55, 480),
});

function Monitors() {
  const { monitorSelection, monitorsList, setMonitorSelection, reQueryMonitors } = useMonitorStore(
    useShallow((s) => ({
      monitorSelection: s.monitorSelection,
      monitorsList: s.monitorsList,
      setMonitorSelection: s.setMonitorSelection,
      reQueryMonitors: s.reQueryMonitors,
    })),
  );
  const [selectType, setSelectType] = useState<MonitorMode>(monitorSelection.mode);
  const [selected, setSelected] = useState(() => new Set(monitorSelection.selectedMonitors));
  const [error, setError] = useState<{ state: boolean; message: string }>({
    state: false,
    message: "error",
  });
  const modalRef = useRef<ModalHandle>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [previewBox, setPreviewBox] = useState(getPreviewBox);
  useEffect(() => {
    const onResize = () => setPreviewBox(getPreviewBox());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const live = useLiveWallpapers(monitorsList, refreshKey);

  useEffect(() => {
    if (modalRef.current) {
      useModalStore.getState().register("monitors", {
        // The list stays current through monitor_connected/disconnected, so opening needs no fetch.
        showModal: () => {
          const saved = useMonitorStore.getState().monitorSelection;
          setSelectType(saved.mode);
          setSelected(new Set(saved.selectedMonitors));
          setRefreshKey((k) => k + 1);
          modalRef.current?.showModal();
        },
        close: () => modalRef.current?.close(),
      });
    }
    return () => useModalStore.getState().unregister("monitors");
  }, []);

  useEffect(() => {
    const disposeConnected = daemonClient.on("monitor_connected", () => {
      setTimeout(() => {
        void reQueryMonitors().then(() => {
          useModalStore.getState().open("monitors");
        });
      }, 300);
    });

    const disposeDisconnected = daemonClient.on("monitor_disconnected", () => {
      setTimeout(() => {
        void reQueryMonitors();
      }, 300);
    });

    return () => {
      disposeConnected();
      disposeDisconnected();
    };
  }, [reQueryMonitors]);

  const closeModal = () => {
    modalRef.current?.close();
  };

  const connectedSelection = (names: Set<string>) =>
    monitorsList.flatMap((m) => (names.has(m.name) ? [m.name] : []));

  const toggleMonitor = (name: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (selectType === "individual") {
        if (!next.has(name)) return new Set([name]);
        next.delete(name);
      } else if (!next.has(name)) {
        next.add(name);
      } else if (connectedSelection(next).length > 2) {
        next.delete(name);
      }
      return next;
    });

  const onSubmit = async () => {
    const selectedMonitors = connectedSelection(selected);

    if (selectedMonitors.length === 0) {
      setError({ state: true, message: "Select at least one display" });
      setTimeout(() => {
        setError((prev) => ({ ...prev, state: false }));
      }, 3000);
      return;
    }

    if (selectType === "individual" && selectedMonitors.length > 1) {
      setError({
        state: true,
        message: "Cannot select more than one display in this mode",
      });
      setTimeout(() => {
        setError((prev) => ({ ...prev, state: false }));
      }, 3000);
      return;
    }

    if ((selectType === "clone" || selectType === "extend") && selectedMonitors.length < 2) {
      setError({ state: true, message: "Select at least two displays" });
      setTimeout(() => {
        setError((prev) => ({ ...prev, state: false }));
      }, 3000);
      return;
    }

    const newSelection: MonitorSelection = {
      selectedMonitors,
      mode: selectType,
    };
    setMonitorSelection(newSelection);
    closeModal();
  };

  const layout = fitMonitorLayout(monitorsList, previewBox);
  const styles: React.CSSProperties = {
    width: layout.width,
    height: layout.height,
  };

  const neoFieldset = cn(
    "fieldset bg-base-200 p-4",
    "rounded-[var(--wp-radius-md)] border-[length:var(--wp-border-w)] border-[var(--wp-border-color)]",
  );

  return (
    <Modal id="monitors" ref={modalRef} title="Choose display" className="w-fit max-w-[92vw]">
      <fieldset className={neoFieldset}>
        <legend className="fieldset-legend text-sm">Display Mode</legend>
        <select
          value={selectType}
          onChange={(e) => {
            setSelectType(e.currentTarget.value as MonitorMode);
          }}
          className="select select-bordered w-full"
        >
          <option value="individual">Wallpaper per display</option>
          <option value="extend" disabled={monitorsList.length < 2}>
            Stretch single wallpaper
          </option>
          <option value="clone" disabled={monitorsList.length < 2}>
            Clone single wallpaper
          </option>
        </select>
      </fieldset>

      <div style={styles} data-testid="monitor-layout" className="relative m-auto">
        {monitorsList.map((monitor, index) => {
          const left = (monitor.x - layout.origin.x) * layout.scale;
          const top = (monitor.y - layout.origin.y) * layout.scale;
          const key = `m-${index}-${monitor.x}-${monitor.y}-${monitor.width}x${monitor.height}-${monitor.refresh_rate}-${monitor.transform}`;

          return (
            <div
              draggable={false}
              style={{
                position: "absolute",
                left,
                top,
              }}
              key={key}
            >
              <MonitorComponent
                monitorsList={monitorsList}
                monitor={monitor}
                isSelected={selected.has(monitor.name)}
                onToggle={() => toggleMonitor(monitor.name)}
                scale={layout.scale * 0.99}
                live={live}
              />
            </div>
          );
        })}
      </div>

      {error.state && (
        <p role="alert" className="text-center text-sm text-error">
          {error.message}
        </p>
      )}

      <div className="modal-action">
        <button type="button" className="btn btn-ghost" onClick={() => modalRef.current?.close()}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={onSubmit}>
          Save
        </button>
      </div>
    </Modal>
  );
}

export default Monitors;

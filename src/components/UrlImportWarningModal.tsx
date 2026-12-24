import type React from "react";
import { useState, useEffect, useRef } from "react";

import Modal, { type ModalHandle } from "./Modal";
import { AlertIcon } from "@/components/ui/icons";

interface UrlImportWarningModalProps {
  isOpen: boolean;
  urls: string[];
  onConfirm: (dontShowAgain: boolean) => void;
  onCancel: () => void;
}

export const UrlImportWarningModal: React.FC<UrlImportWarningModalProps> = ({
  isOpen,
  urls,
  onConfirm,
  onCancel,
}) => {
  const modalRef = useRef<ModalHandle>(null);
  const [dontShowAgain, setDontShowAgain] = useState(false);

  // Bridges parent-controlled `isOpen` prop (toggled from multiple handlers in Gallery) to imperative <dialog>.
  useEffect(() => {
    if (isOpen) {
      modalRef.current?.showModal();
    } else {
      modalRef.current?.close();
    }
  }, [isOpen]);

  return (
    <Modal
      ref={modalRef}
      title={
        <span className="flex items-center gap-2 text-warning">
          <AlertIcon type="warning" className="size-6" />
          Import from the internet
        </span>
      }
      onClose={onCancel}
      className="max-w-md"
    >
      <p className="text-sm text-muted">
        You are about to download and import{" "}
        <strong>
          {urls.length} image{urls.length > 1 ? "s" : ""}
        </strong>{" "}
        from the internet. Downloading files from untrusted sources can be dangerous.
      </p>
      <div className="max-h-32 overflow-y-auto rounded bg-base-200 p-2 text-xs font-mono break-all">
        {urls.map((url) => (
          <div key={url} className="truncate" title={url}>
            {url}
          </div>
        ))}
      </div>
      <div className="form-control">
        <label className="label cursor-pointer justify-start gap-2">
          <input
            type="checkbox"
            className="checkbox checkbox-sm"
            checked={dontShowAgain}
            onChange={(e) => setDontShowAgain(e.target.checked)}
          />
          <span className="label-text text-sm">Don&apos;t show this warning again</span>
        </label>
      </div>
      <div className="modal-action">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn btn-warning" onClick={() => onConfirm(dontShowAgain)}>
          Download &amp; Import
        </button>
      </div>
    </Modal>
  );
};

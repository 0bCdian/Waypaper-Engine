import type React from "react";
import { useEffect, useRef } from "react";

import Modal, { type ModalHandle } from "./Modal";
import { AlertIcon } from "@/components/ui/icons";

interface WallhavenDisclaimerModalProps {
  isOpen: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const WallhavenDisclaimerModal: React.FC<WallhavenDisclaimerModalProps> = ({
  isOpen,
  onConfirm,
  onCancel,
}) => {
  const modalRef = useRef<ModalHandle>(null);

  // Bridges parent-controlled `isOpen` prop (toggled by multiple handlers in WallhavenSettingsSection) to <dialog>.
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
          <AlertIcon type="warning" className="size-6 shrink-0" />
          Enable Wallhaven
        </span>
      }
      onClose={onCancel}
      className="max-w-lg"
    >
      <div className="space-y-3 text-sm text-muted">
        <p>
          By enabling this feature you are connecting to <strong>wallhaven.cc</strong>, a
          third-party service that is not operated, controlled, or audited by the developer of this
          application.
        </p>

        <p>Please be aware of the following:</p>

        <ul className="list-disc list-inside space-y-1.5 pl-1">
          <li>
            Search queries and your API key (if provided) are transmitted over the network to
            Wallhaven&apos;s servers.
          </li>
          <li>
            Wallhaven hosts <strong>user-uploaded content</strong> including NSFW material. Content
            safety is not guaranteed even with purity filters enabled.
          </li>
          <li>
            Wallpaper images are downloaded from external URLs that the developer does not control
            or verify.
          </li>
          <li>
            Standard internet risks apply: your network traffic may be visible to your ISP, network
            administrator, or Wallhaven itself, and downloaded files could theoretically be
            malicious.
          </li>
        </ul>

        <p className="font-semibold text-muted pt-1">
          The developer of this application is not responsible for any damages, data exposure, or
          objectionable content encountered through this feature. Use at your own risk.
        </p>
      </div>

      <div className="modal-action">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn btn-warning" onClick={onConfirm}>
          I Understand, Enable Wallhaven
        </button>
      </div>
    </Modal>
  );
};

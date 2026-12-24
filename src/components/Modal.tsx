import { useRef, useImperativeHandle, useCallback, type Ref, type ReactNode } from "react";
import { CloseButton } from "./ui";
import { cn } from "@/utils/cn";

export interface ModalHandle {
  showModal: () => void;
  close: () => void;
}

interface ModalProps {
  id?: string;
  title: ReactNode;
  children: ReactNode;
  className?: string;
  onClose?: () => void;
  draggable?: boolean;
}

function Modal({
  id,
  title,
  children,
  className = "max-w-lg",
  onClose,
  draggable,
  ref,
}: ModalProps & { ref?: Ref<ModalHandle> }) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useImperativeHandle(ref, () => ({
    showModal: () => {
      const el = dialogRef.current;
      if (el && typeof el.showModal === "function") {
        el.showModal();
      }
    },
    close: () => {
      const el = dialogRef.current;
      if (el && typeof el.close === "function") {
        el.close();
      }
    },
  }));

  const handleClose = useCallback(() => {
    dialogRef.current?.close();
    onClose?.();
  }, [onClose]);

  return (
    <dialog
      draggable={draggable}
      id={id}
      className="modal"
      ref={dialogRef}
      onCancel={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className={cn("modal-box flex max-h-[90vh] flex-col overflow-hidden p-0", className)}>
        <header className="wp-modal__header--bar flex shrink-0 items-center justify-between gap-4 px-6 py-4">
          <h2 className="min-w-0 text-xl text-base-content">{title}</h2>
          <CloseButton onClick={handleClose} />
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-6">{children}</div>
      </div>
      <form method="dialog" className="modal-backdrop">
        <button type="button" onClick={handleClose}>
          close
        </button>
      </form>
    </dialog>
  );
}

export default Modal;

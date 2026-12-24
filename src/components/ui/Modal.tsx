import {
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  type Ref,
  type ReactNode,
} from "react";
import { useModalStore, type ModalId } from "../../stores/modalStore";
import { CloseButton } from "./CloseButton";
import { cn } from "@/utils/cn";

export interface ModalHandle {
  showModal: () => void;
  close: () => void;
}

interface ModalProps {
  /** Makes the modal openable from anywhere through the modal store. */
  id?: ModalId;
  /** Controls the dialog from state; leave unset to open it through the ref or the store. */
  isOpen?: boolean;
  /** Runs before each opening through the ref or the store. */
  onOpen?: () => void;
  title: ReactNode;
  children: ReactNode;
  className?: string;
  onClose?: () => void;
}

function Modal({
  id,
  isOpen,
  onOpen,
  title,
  children,
  className = "max-w-lg",
  onClose,
  ref,
}: ModalProps & { ref?: Ref<ModalHandle> }) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const show = () => {
    const el = dialogRef.current;
    if (el && typeof el.showModal === "function") {
      el.showModal();
    }
  };
  const hide = () => {
    const el = dialogRef.current;
    if (el && typeof el.close === "function") {
      el.close();
    }
  };
  const open = () => {
    onOpen?.();
    show();
  };

  useImperativeHandle(ref, () => ({ showModal: open, close: hide }));

  const openFromStore = useEffectEvent(open);
  useEffect(() => {
    if (!id) return;
    useModalStore.getState().register(id, { showModal: () => openFromStore(), close: hide });
    return () => useModalStore.getState().unregister(id);
  }, [id]);

  useEffect(() => {
    if (isOpen === undefined) return;
    if (isOpen) show();
    else hide();
  }, [isOpen]);

  const handleClose = useCallback(() => {
    dialogRef.current?.close();
    onClose?.();
  }, [onClose]);

  return (
    <dialog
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

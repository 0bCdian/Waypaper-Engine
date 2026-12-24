import { useToastStore, type ToastType } from "../../stores/toastStore";
import { useShallow } from "zustand/react/shallow";
import { ImageProcessingProgress } from "../gallery/ImageProcessingProgress";
import { AlertIcon } from "@/components/ui/icons";

const ToastContainer = () => {
  const { toasts, removeToast } = useToastStore(
    useShallow((s) => ({ toasts: s.toasts, removeToast: s.removeToast })),
  );

  const getAlertClass = (type: ToastType): string => {
    switch (type) {
      case "success":
        return "alert-success";
      case "error":
        return "alert-error";
      case "warning":
        return "alert-warning";
      case "info":
        return "alert-info";
      default:
        return "alert-info";
    }
  };

  return (
    <div className="toast toast-end toast-top z-[10000] pointer-events-none [&>*]:pointer-events-auto">
      <ImageProcessingProgress />
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`alert ${getAlertClass(toast.type)} cursor-pointer shadow-lg`}
          onClick={() => removeToast(toast.id)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              removeToast(toast.id);
            }
          }}
          role="button"
          tabIndex={0}
        >
          <AlertIcon type={toast.type} className="size-6 shrink-0" keepStroke />
          <span>{toast.message}</span>
          <button
            className="btn btn-ghost btn-sm"
            onClick={(e) => {
              e.stopPropagation();
              removeToast(toast.id);
            }}
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
};

export default ToastContainer;

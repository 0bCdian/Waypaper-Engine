import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/utils/cn";

const MARGIN = 8;

const clamp = (value: number, max: number) => Math.max(MARGIN, Math.min(value, max - MARGIN));

const PLACEMENTS = {
  "above-end": (anchor: DOMRect, width: number, height: number) => {
    const above = anchor.top - height - 4;
    return {
      left: clamp(anchor.right - width, window.innerWidth - width),
      top: clamp(above < MARGIN ? anchor.bottom + 4 : above, window.innerHeight - height),
    };
  },
  "below-start": (anchor: DOMRect, width: number, height: number) => {
    const below = anchor.bottom + 4;
    const fits = below + height <= window.innerHeight - MARGIN;
    return {
      left: clamp(anchor.left, window.innerWidth - width),
      top: fits ? below : anchor.top - height - 4,
    };
  },
};

/** A floating panel next to `anchorRef`, closed by Escape or a press outside it. */
export function AnchoredPopover({
  anchorRef,
  placement,
  onClose,
  className,
  children,
}: {
  anchorRef: RefObject<HTMLElement | null>;
  placement: keyof typeof PLACEMENTS;
  onClose: () => void;
  className: string;
  children: ReactNode;
}) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const popover = popoverRef.current;
    if (!anchor || !popover) return;
    const { offsetWidth, offsetHeight } = popover;
    setPos(PLACEMENTS[placement](anchor.getBoundingClientRect(), offsetWidth, offsetHeight));
  }, [anchorRef, placement]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={popoverRef}
      className={cn(
        "fixed z-[200] rounded-[var(--wp-radius-sm)] border border-base-300 bg-base-100 shadow-[var(--wp-elev-2,none)]",
        className,
      )}
      style={pos ? { left: pos.left, top: pos.top } : { opacity: 0, left: -9999, top: -9999 }}
    >
      {children}
    </div>,
    document.body,
  );
}

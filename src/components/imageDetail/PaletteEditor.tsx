import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  canonicalHex,
  colorPickerValue,
  hexToRgbTuple,
  hslToRgb255,
  rgb255ToHsl,
  rgbTupleToHex,
} from "../../utils/hexColor";

export function PalettePopoverColorFields({
  draftHex,
  onPickHex,
}: {
  draftHex: string;
  onPickHex: (hex: string) => void;
}) {
  const canonicalDraft = useMemo(() => colorPickerValue(draftHex), [draftHex]);

  const hexFocusedRef = useRef(false);
  const rgbWrapFocusedRef = useRef(false);
  const hslWrapFocusedRef = useRef(false);

  const [hexField, setHexField] = useState(() => colorPickerValue(draftHex));
  const [rField, setRField] = useState("0");
  const [gField, setGField] = useState("0");
  const [bField, setBField] = useState("0");
  const [hField, setHField] = useState("0");
  const [sField, setSField] = useState("0");
  const [lField, setLField] = useState("0");

  const syncAllFromHex = useCallback((hex: string) => {
    const c = colorPickerValue(hex);
    const t = hexToRgbTuple(c);
    setHexField(c);
    if (t) {
      const [r, g, b] = t;
      setRField(String(r));
      setGField(String(g));
      setBField(String(b));
      const hsl = rgb255ToHsl(r, g, b);
      setHField(String(hsl.h));
      setSField(String(hsl.s));
      setLField(String(hsl.l));
    }
  }, []);

  useLayoutEffect(() => {
    if (hexFocusedRef.current || rgbWrapFocusedRef.current || hslWrapFocusedRef.current) {
      return;
    }
    syncAllFromHex(draftHex);
  }, [draftHex, syncAllFromHex]);

  const pushValidHex = useCallback(
    (hex: string) => {
      const c = canonicalHex(hex);
      if (c) onPickHex(c);
    },
    [onPickHex],
  );

  const commitRgb = useCallback(() => {
    const r = Number.parseInt(rField, 10);
    const g = Number.parseInt(gField, 10);
    const b = Number.parseInt(bField, 10);
    if (
      Number.isFinite(r) &&
      Number.isFinite(g) &&
      Number.isFinite(b) &&
      r >= 0 &&
      r <= 255 &&
      g >= 0 &&
      g <= 255 &&
      b >= 0 &&
      b <= 255
    ) {
      const hex = rgbTupleToHex(r, g, b);
      pushValidHex(hex);
      syncAllFromHex(hex);
    } else {
      syncAllFromHex(canonicalDraft);
    }
  }, [rField, gField, bField, pushValidHex, syncAllFromHex, canonicalDraft]);

  const commitHsl = useCallback(() => {
    const h = Number.parseFloat(hField);
    const s = Number.parseFloat(sField);
    const l = Number.parseFloat(lField);
    if (
      Number.isFinite(h) &&
      Number.isFinite(s) &&
      Number.isFinite(l) &&
      s >= 0 &&
      s <= 100 &&
      l >= 0 &&
      l <= 100
    ) {
      const [r, g, b] = hslToRgb255(h, Math.round(s), Math.round(l));
      const hex = rgbTupleToHex(r, g, b);
      pushValidHex(hex);
      syncAllFromHex(hex);
    } else {
      syncAllFromHex(canonicalDraft);
    }
  }, [hField, sField, lField, pushValidHex, syncAllFromHex, canonicalDraft]);

  const inputCls =
    "input input-bordered input-xs min-w-0 w-full font-mono tabular-nums rounded-[var(--wp-radius-sm)]";
  const labelCls = "mb-0.5 block text-xs font-semibold uppercase tracking-wide";

  return (
    <div className="mt-2 space-y-2 border-t border-base-content/10 pt-2">
      <div>
        <label className={labelCls} htmlFor="palette-popover-hex">
          Hex
        </label>
        <input
          id="palette-popover-hex"
          type="text"
          className={inputCls}
          value={hexField}
          spellCheck={false}
          autoComplete="off"
          onFocus={() => {
            hexFocusedRef.current = true;
          }}
          onBlur={() => {
            hexFocusedRef.current = false;
            const c = canonicalHex(hexField.trim());
            if (c) {
              pushValidHex(c);
              syncAllFromHex(c);
            } else {
              syncAllFromHex(canonicalDraft);
            }
          }}
          onChange={(e) => setHexField(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
        />
      </div>

      <div
        onFocusCapture={() => {
          rgbWrapFocusedRef.current = true;
        }}
        onBlurCapture={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          rgbWrapFocusedRef.current = false;
          commitRgb();
        }}
      >
        <span className={labelCls}>RGB (0–255)</span>
        <div className="mt-1 grid grid-cols-3 gap-1">
          <input
            aria-label="Red 0–255"
            type="text"
            inputMode="numeric"
            className={inputCls}
            value={rField}
            onChange={(e) => setRField(e.target.value)}
          />
          <input
            aria-label="Green 0–255"
            type="text"
            inputMode="numeric"
            className={inputCls}
            value={gField}
            onChange={(e) => setGField(e.target.value)}
          />
          <input
            aria-label="Blue 0–255"
            type="text"
            inputMode="numeric"
            className={inputCls}
            value={bField}
            onChange={(e) => setBField(e.target.value)}
          />
        </div>
      </div>

      <div
        onFocusCapture={() => {
          hslWrapFocusedRef.current = true;
        }}
        onBlurCapture={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          hslWrapFocusedRef.current = false;
          commitHsl();
        }}
      >
        <span className={labelCls}>HSL (h° / s% / l%)</span>
        <div className="mt-1 grid grid-cols-3 gap-1">
          <input
            aria-label="Hue degrees"
            type="text"
            inputMode="decimal"
            className={inputCls}
            value={hField}
            onChange={(e) => setHField(e.target.value)}
          />
          <input
            aria-label="Saturation percent"
            type="text"
            inputMode="decimal"
            className={inputCls}
            value={sField}
            onChange={(e) => setSField(e.target.value)}
          />
          <input
            aria-label="Lightness percent"
            type="text"
            inputMode="decimal"
            className={inputCls}
            value={lField}
            onChange={(e) => setLField(e.target.value)}
          />
        </div>
      </div>
    </div>
  );
}

export function PaletteSwatchChip({
  fill,
  title,
  ariaLabelCopy,
  ariaLabelRemove,
  onCopy,
  onOpenColorPopover,
  onRemove,
}: {
  fill: string;
  title: string;
  ariaLabelCopy: string;
  ariaLabelRemove: string;
  onCopy: () => void;
  onOpenColorPopover: () => void;
  onRemove: () => void;
}) {
  const copyDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copyDelayRef.current) clearTimeout(copyDelayRef.current);
    },
    [],
  );

  const armCopy = useCallback(() => {
    if (copyDelayRef.current) clearTimeout(copyDelayRef.current);
    copyDelayRef.current = setTimeout(() => {
      copyDelayRef.current = null;
      onCopy();
    }, 230);
  }, [onCopy]);

  const cancelCopyArm = useCallback(() => {
    if (copyDelayRef.current) {
      clearTimeout(copyDelayRef.current);
      copyDelayRef.current = null;
    }
  }, []);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLButtonElement>) => {
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        cancelCopyArm();
        onRemove();
      }
    },
    [cancelCopyArm, onRemove],
  );

  return (
    <div className="group relative size-8 shrink-0 focus-within:z-[1]">
      <button
        type="button"
        className="relative z-10 size-full shrink-0 border-[var(--wp-border-w)] border-[var(--wp-border-color)] rounded-[var(--wp-radius-md)] shadow-[var(--wp-elev-1)] transition-[transform,box-shadow,ring-color] hover:-translate-y-px hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-base-200"
        style={{ backgroundColor: fill }}
        title={title}
        aria-label={ariaLabelCopy}
        onClick={armCopy}
        onDoubleClick={(e) => {
          e.preventDefault();
          cancelCopyArm();
          onOpenColorPopover();
        }}
        onKeyDown={handleKeyDown}
      />
      {/* Inset delete affordance — hidden by default, revealed on group-hover/focus-within */}
      <div className="pointer-events-none absolute inset-0 z-20 flex items-end justify-end p-0.5">
        <button
          type="button"
          className="pointer-events-auto flex size-3 items-center justify-center rounded-full opacity-0 transition-opacity duration-[120ms] group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
          style={{
            background: "oklch(0 0 0 / 0.35)",
            backdropFilter: "blur(2px)",
            color: "white",
            fontSize: "9px",
            lineHeight: 1,
          }}
          aria-label={ariaLabelRemove}
          title="Remove"
          tabIndex={-1}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            cancelCopyArm();
            onRemove();
          }}
        >
          ×
        </button>
      </div>
    </div>
  );
}

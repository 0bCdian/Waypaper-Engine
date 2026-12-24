import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { HexColorPicker } from "react-colorful";
import { useImageDetailStore } from "../../stores/imageDetailStore";
import { useImagesStore } from "../../stores/images";
import { useShallow } from "zustand/react/shallow";
import { confirmDialog } from "../ui/ConfirmDialog";
import { useToastStore } from "../../stores/toastStore";
import { webPreviewPlaybackKind } from "../../utils/webPreviewPlayback";
import { isKeyboardTargetInsideEditableField } from "../../utils/keyboardTarget";
import { playMutedVideoWhenReady } from "../../utils/videoPreview";
import type { Image as DaemonImage } from "../../../electron/daemon-go-types";
import { WebWallpaperConfigForm } from "./WebWallpaperConfigForm";
import { PalettePopoverColorFields, PaletteSwatchChip } from "./PaletteEditor";
import { daemonClient } from "@/client/index";
import {
  canonicalHex,
  colorPickerValue,
  normalizedPalette,
  palettesEqual,
  swatchCssFill,
} from "../../utils/hexColor";

const MAX_PALETTE_COLORS = 12;

async function trySaveImageDetails(
  imageId: number,
  tags: string[],
  colors: string[],
): Promise<{ ok: boolean; error?: string }> {
  try {
    await daemonClient.updateImage(imageId, { tags, colors });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : undefined };
  }
  try {
    const freshImage = await daemonClient.getImage(imageId);
    useImageDetailStore.getState().open(freshImage);
  } catch {
    // The write succeeded; a failed refresh must not report a failed save.
  }
  useImagesStore.getState().reQueryImages();
  return { ok: true };
}

async function tryPerformImageRename(imageId: number, newName: string): Promise<boolean> {
  try {
    const updated = await useImagesStore.getState().renameImage(imageId, newName);
    useImageDetailStore.getState().open(updated as unknown as DaemonImage);
    return true;
  } catch {
    return false;
  }
}

async function tryCopyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const PALETTE_POPOVER_PANEL_WIDTH = 300;
const PALETTE_POPOVER_EST_HEIGHT = 468;
const PALETTE_POPOVER_VIEW_MARGIN = 12;

function clampPalettePopoverPosition(anchor: DOMRect): { left: number; top: number } {
  const gap = 10;
  let left = anchor.left + anchor.width / 2 - PALETTE_POPOVER_PANEL_WIDTH / 2;
  let top = anchor.top - PALETTE_POPOVER_EST_HEIGHT - gap;

  left = Math.max(
    PALETTE_POPOVER_VIEW_MARGIN,
    Math.min(left, window.innerWidth - PALETTE_POPOVER_PANEL_WIDTH - PALETTE_POPOVER_VIEW_MARGIN),
  );

  if (top < PALETTE_POPOVER_VIEW_MARGIN) {
    top = anchor.bottom + gap;
  }
  top = Math.max(
    PALETTE_POPOVER_VIEW_MARGIN,
    Math.min(top, window.innerHeight - PALETTE_POPOVER_EST_HEIGHT - PALETTE_POPOVER_VIEW_MARGIN),
  );

  return { left, top };
}

type PalettePopoverState =
  | { mode: "add"; draftHex: string }
  | { mode: "replace"; index: number; draftHex: string };

function DetailHoverVideo({ src, poster }: { src: string; poster?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const cancelPlayRef = useRef<(() => void) | null>(null);
  return (
    <div
      className="w-full"
      onPointerEnter={() => {
        cancelPlayRef.current?.();
        const v = ref.current;
        if (v) cancelPlayRef.current = playMutedVideoWhenReady(v);
      }}
      onPointerLeave={() => {
        cancelPlayRef.current?.();
        cancelPlayRef.current = null;
        const v = ref.current;
        if (v) {
          v.pause();
          v.currentTime = 0;
        }
      }}
    >
      <video
        ref={ref}
        src={src}
        poster={poster}
        className="w-full rounded-[var(--wp-radius-md)] object-cover"
        muted
        loop
        playsInline
        preload="auto"
        onEnded={(e) => {
          const v = e.currentTarget;
          v.currentTime = 0;
          void v.play().catch(() => {});
        }}
      />
    </div>
  );
}

function ImageDetailSidebar() {
  const { selectedImage, isOpen, close } = useImageDetailStore(
    useShallow((s) => ({
      selectedImage: s.selectedImage,
      isOpen: s.isOpen,
      close: s.close,
    })),
  );
  const addToast = useToastStore((s) => s.addToast);
  const copyPaletteColor = useCallback(
    async (hex: string) => {
      const ok = await tryCopyToClipboard(hex);
      if (ok) {
        const label = hex.length > 28 ? `${hex.slice(0, 28)}…` : hex;
        addToast(`Copied to clipboard: ${label}`, "success", 2500);
      } else {
        addToast("Could not copy color to clipboard", "error", 4000);
      }
    },
    [addToast],
  );
  const openDetailFromConfigForm = useCallback((img: DaemonImage) => {
    useImageDetailStore.getState().open(img);
  }, []);
  const [tags, setTags] = useState<string[]>([]);
  const [editColors, setEditColors] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [allTags, setAllTags] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [editName, setEditName] = useState("");
  const [renaming, setRenaming] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  /** First change appends one swatch; later changes update that index until the next add popover open. */
  const addPickerSessionRef = useRef<{ provisionalIndex: number | null }>({
    provisionalIndex: null,
  });

  const palettePopoverRef = useRef<PalettePopoverState | null>(null);
  const [palettePopover, setPalettePopover] = useState<PalettePopoverState | null>(null);
  const [palettePopoverPosition, setPalettePopoverPosition] = useState<{
    left: number;
    top: number;
  } | null>(null);

  const paletteRowAnchorRef = useRef<HTMLDivElement>(null);
  const imageDetailBodyScrollRef = useRef<HTMLDivElement>(null);

  palettePopoverRef.current = palettePopover;

  const resetAddPalettePickerSession = useCallback(() => {
    addPickerSessionRef.current = { provisionalIndex: null };
  }, []);

  const closePalettePopover = useCallback(() => {
    setPalettePopover(null);
    setPalettePopoverPosition(null);
  }, []);

  const openPalettePopoverAdd = useCallback(() => {
    if (editColors.length >= MAX_PALETTE_COLORS) return;
    resetAddPalettePickerSession();
    setPalettePopover({ mode: "add", draftHex: "#808080" });
  }, [editColors.length, resetAddPalettePickerSession]);

  const openPalettePopoverReplace = useCallback((index: number, rawHex: string) => {
    setPalettePopover({
      mode: "replace",
      index,
      draftHex: colorPickerValue(rawHex),
    });
  }, []);

  const prevSelectedImageRef = useRef(selectedImage);
  if (selectedImage !== prevSelectedImageRef.current) {
    prevSelectedImageRef.current = selectedImage;
    if (selectedImage) {
      setTags([...(selectedImage.tags ?? [])]);
      setEditName(selectedImage.name);
      setEditColors([...(selectedImage.colors ?? [])]);
    }
  }

  // Refetches tag suggestions when sidebar opens; `isOpen` is flipped by external zustand store callers.
  useEffect(() => {
    if (isOpen) {
      void daemonClient
        .getImageTags()
        .then((resp) => {
          setAllTags(resp.tags ?? []);
        })
        .catch(() => {});
    }
  }, [isOpen]);

  useEffect(() => {
    addPickerSessionRef.current = { provisionalIndex: null };
    closePalettePopover();
  }, [selectedImage?.id, closePalettePopover]);

  const suggestions = useMemo(() => {
    if (!tagInput.trim()) return [];
    const term = tagInput.toLowerCase();
    const tagSet = new Set(tags.map((t) => t.toLowerCase()));
    return allTags
      .filter((t) => t.toLowerCase().includes(term) && !tagSet.has(t.toLowerCase()))
      .slice(0, 8);
  }, [tagInput, allTags, tags]);

  const addTag = useCallback(
    (tag: string) => {
      const trimmed = tag.trim().toLowerCase();
      if (!trimmed) return;
      if (tags.some((t) => t.toLowerCase() === trimmed)) return;
      setTags((prev) => [...prev, trimmed]);
      setTagInput("");
      setShowSuggestions(false);
    },
    [tags],
  );

  const removeTag = useCallback((tag: string) => {
    setTags((prev) => prev.filter((t) => t !== tag));
  }, []);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") {
        e.preventDefault();
        addTag(tagInput);
      } else if (e.key === "Backspace" && tagInput === "" && tags.length > 0) {
        setTags((prev) => prev.slice(0, -1));
      } else if (e.key === "Escape") {
        e.stopPropagation();
        setShowSuggestions(false);
      }
    },
    [tagInput, tags, addTag],
  );

  const removePaletteColor = useCallback((index: number) => {
    setEditColors((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const applyAddPaletteColorHex = useCallback((hex: string) => {
    const canon = canonicalHex(hex);
    if (!canon) return;
    const session = addPickerSessionRef.current;

    setEditColors((prev) => {
      if (prev.length >= MAX_PALETTE_COLORS) return prev;

      if (session.provisionalIndex !== null) {
        const i = session.provisionalIndex;
        if (i >= 0 && i < prev.length) {
          const next = [...prev];
          next[i] = canon;
          return next;
        }
        session.provisionalIndex = null;
      }

      if (prev.some((p) => canonicalHex(p.trim()) === canon)) return prev;
      const next = [...prev, canon];
      session.provisionalIndex = next.length - 1;
      return next;
    });
  }, []);

  const replacePaletteColorAt = useCallback((index: number, hex: string) => {
    const canon = canonicalHex(hex);
    if (!canon) return;
    setEditColors((prev) => {
      if (index < 0 || index >= prev.length) return prev;
      const next = [...prev];
      next[index] = canon;
      return next;
    });
  }, []);

  const handlePopoverColorChange = useCallback(
    (hex: string) => {
      const canon = canonicalHex(hex);
      if (!canon) return;
      setPalettePopover((p) => (p ? { ...p, draftHex: canon } : p));
      const ctx = palettePopoverRef.current;
      if (!ctx) return;
      if (ctx.mode === "add") {
        applyAddPaletteColorHex(canon);
      } else {
        replacePaletteColorAt(ctx.index, canon);
      }
    },
    [applyAddPaletteColorHex, replacePaletteColorAt],
  );

  const palettePopoverLayoutKey =
    palettePopover === null
      ? null
      : palettePopover.mode === "add"
        ? "add"
        : `replace:${palettePopover.index}`;

  useLayoutEffect(() => {
    if (palettePopoverLayoutKey === null) {
      setPalettePopoverPosition(null);
      return;
    }
    const updatePosition = () => {
      const el = paletteRowAnchorRef.current;
      if (!el) return;
      setPalettePopoverPosition(clampPalettePopoverPosition(el.getBoundingClientRect()));
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    const scrollEl = imageDetailBodyScrollRef.current;
    scrollEl?.addEventListener("scroll", updatePosition, { passive: true });
    return () => {
      window.removeEventListener("resize", updatePosition);
      scrollEl?.removeEventListener("scroll", updatePosition);
    };
  }, [palettePopoverLayoutKey]);

  const onPalettePopoverKeyDown = useEffectEvent((e: globalThis.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closePalettePopover();
    }
  });

  useEffect(() => {
    if (palettePopoverLayoutKey === null) return;
    const handler = (e: globalThis.KeyboardEvent) => onPalettePopoverKeyDown(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [palettePopoverLayoutKey]);

  useEffect(() => {
    if (!isOpen) closePalettePopover();
  }, [isOpen, closePalettePopover]);

  const handleSave = useCallback(async () => {
    if (!selectedImage) return;
    for (const raw of editColors) {
      const t = raw.trim();
      if (!t) continue;
      if (!canonicalHex(t)) {
        addToast(`Invalid hex color: ${t}`, "error", 3500);
        return;
      }
    }
    const colorsToSave = normalizedPalette(editColors);
    if (colorsToSave.length > MAX_PALETTE_COLORS) {
      addToast(`At most ${MAX_PALETTE_COLORS} palette colors`, "error", 3000);
      return;
    }
    setSaving(true);
    const pending = tagInput.trim().toLowerCase();
    const tagsToSave =
      pending && !tags.some((t) => t.toLowerCase() === pending) ? [...tags, pending] : tags;
    const { ok, error } = await trySaveImageDetails(selectedImage.id, tagsToSave, colorsToSave);
    if (ok) setTagInput("");
    addToast(
      ok ? "Details saved" : error ? `Failed to save: ${error}` : "Failed to save",
      ok ? "success" : "error",
      ok ? 2000 : undefined,
    );
    setSaving(false);
  }, [selectedImage, tags, tagInput, editColors, addToast]);

  const submitRename = useCallback(async () => {
    if (!selectedImage) return;
    const trimmed = editName.trim();
    if (!trimmed || trimmed === selectedImage.name) {
      setEditName(selectedImage.name);
      return;
    }
    setRenaming(true);
    if (await tryPerformImageRename(selectedImage.id, trimmed)) {
      addToast("Image renamed", "success", 2000);
    } else {
      addToast("Failed to rename image", "error");
      setEditName(selectedImage.name);
    }
    setRenaming(false);
  }, [selectedImage, editName, addToast]);

  const hasChanges = useMemo(() => {
    const originalTags = selectedImage?.tags ?? [];
    if (tagInput.trim()) return true;
    if (originalTags.length !== tags.length) return true;
    const tagSet = new Set(originalTags);
    if (tags.some((t) => !tagSet.has(t))) return true;

    const originalColors = selectedImage?.colors ?? [];
    return !palettesEqual(editColors, originalColors);
  }, [selectedImage?.tags, selectedImage?.colors, tags, tagInput, editColors]);

  /** Closes the panel, asking first when there are unsaved edits; resolves false if the user keeps them. */
  const requestClose = useCallback(async () => {
    if (
      hasChanges &&
      !(await confirmDialog({
        title: "Discard changes?",
        message: "You have unsaved tag or palette edits.",
        confirmLabel: "Discard",
        danger: true,
      }))
    )
      return false;
    close();
    return true;
  }, [hasChanges, close]);

  const onEscape = useEffectEvent((e: globalThis.KeyboardEvent) => {
    if (e.key !== "Escape" || palettePopoverLayoutKey !== null) return;
    if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
    if (isKeyboardTargetInsideEditableField(e.target)) return;
    void requestClose();
  });

  useEffect(() => {
    if (!isOpen) return;
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [isOpen]);

  const { pathname } = useLocation();
  const closeOnNavigation = useEffectEvent(() => {
    if (useImageDetailStore.getState().isOpen) void requestClose();
  });
  useEffect(() => closeOnNavigation(), [pathname]);

  return (
    <>
      {/* Overlay backdrop — click to close, same as left drawer */}
      <button
        type="button"
        className={`fixed inset-0 z-40 bg-black/20 transition-opacity duration-300 ${
          isOpen ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        onClick={requestClose}
        tabIndex={isOpen ? 0 : -1}
        aria-label="close sidebar"
      />
      <div
        className={`neo-card fixed inset-y-0 right-0 z-50 flex w-full lg:w-[min(32rem,calc(100vw-2rem))] flex-col border-l border-base-300 bg-base-200 shadow-xl transition-transform duration-300 ease-in-out ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-base-300 px-4 py-3">
          <h3 className="text-base font-semibold text-base-content">Image Details</h3>
          <button
            type="button"
            className="btn btn-ghost btn-sm btn-square"
            aria-label="Close"
            onClick={requestClose}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 20 20"
              fill="currentColor"
              className="size-5"
            >
              <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
            </svg>
          </button>
        </div>

        {selectedImage && (
          <div className="flex flex-1 flex-col min-h-0">
            <div
              ref={imageDetailBodyScrollRef}
              className="flex flex-1 flex-col gap-4 overflow-y-auto p-4"
            >
              {/* Preview */}
              {(() => {
                const thumb = selectedImage.thumbnails?.default?.trim();
                const webKind =
                  selectedImage.media_type === "web"
                    ? webPreviewPlaybackKind(selectedImage.preview_path)
                    : null;
                const previewPath = selectedImage.preview_path?.trim();

                if (selectedImage.media_type === "video") {
                  const videoSrc = selectedImage.preview_path?.trim() || selectedImage.path;
                  return thumb || videoSrc ? (
                    <DetailHoverVideo src={videoSrc} poster={thumb || undefined} />
                  ) : null;
                }

                if (webKind === "video" && previewPath) {
                  return <DetailHoverVideo src={previewPath} poster={thumb || undefined} />;
                }

                if (webKind === "animatedImage" && previewPath) {
                  return (
                    <img
                      src={previewPath}
                      alt={selectedImage.name}
                      className="w-full rounded-[var(--wp-radius-md)] object-cover"
                    />
                  );
                }

                if (thumb) {
                  return (
                    <img
                      src={thumb}
                      alt={selectedImage.name}
                      className="w-full rounded-[var(--wp-radius-md)] object-cover"
                    />
                  );
                }
                return null;
              })()}

              {/* Editable name */}
              <div className="space-y-1">
                <label
                  htmlFor="image-detail-name"
                  className="text-xs font-semibold uppercase tracking-wide"
                  style={{ color: "var(--wp-text-muted)" }}
                >
                  Name
                </label>
                <input
                  id="image-detail-name"
                  ref={nameInputRef}
                  type="text"
                  className="input input-bordered input-sm w-full font-medium"
                  value={editName}
                  disabled={renaming}
                  onChange={(e) => setEditName(e.target.value)}
                  onBlur={() => void submitRename()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      nameInputRef.current?.blur();
                    } else if (e.key === "Escape") {
                      e.stopPropagation();
                      setEditName(selectedImage.name);
                      nameInputRef.current?.blur();
                    }
                  }}
                />
              </div>

              {/* Metadata */}
              <dl className="grid grid-cols-[5rem_1fr] gap-x-3 gap-y-1 text-sm">
                <dt
                  className="text-xs uppercase tracking-wide"
                  style={{ color: "var(--wp-text-faint)" }}
                >
                  ID
                </dt>
                <dd>{selectedImage.id}</dd>
                <dt
                  className="text-xs uppercase tracking-wide"
                  style={{ color: "var(--wp-text-faint)" }}
                >
                  Dimensions
                </dt>
                <dd>
                  {selectedImage.width} &times; {selectedImage.height}
                </dd>
                <dt
                  className="text-xs uppercase tracking-wide"
                  style={{ color: "var(--wp-text-faint)" }}
                >
                  Format
                </dt>
                <dd>{selectedImage.format.toUpperCase()}</dd>
                <dt
                  className="text-xs uppercase tracking-wide"
                  style={{ color: "var(--wp-text-faint)" }}
                >
                  Size
                </dt>
                <dd>{formatFileSize(selectedImage.file_size)}</dd>
              </dl>

              {/* Palette — editable for all media types (videos/web ship empty until set) */}
              <div className="space-y-2">
                <div
                  className="text-xs font-semibold uppercase tracking-wide"
                  style={{ color: "var(--wp-text-muted)" }}
                >
                  Palette
                </div>
                <div ref={paletteRowAnchorRef} className="flex flex-wrap items-center gap-2">
                  {editColors.map((c, i) => (
                    <PaletteSwatchChip
                      key={`${c}-${i}`}
                      fill={swatchCssFill(c)}
                      title="Copy hex · double-click to edit"
                      ariaLabelCopy={`Palette color ${i + 1}, click to copy`}
                      ariaLabelRemove={`Remove color ${i + 1}`}
                      onCopy={() => void copyPaletteColor(canonicalHex(c.trim()) ?? c.trim())}
                      onOpenColorPopover={() => openPalettePopoverReplace(i, c)}
                      onRemove={() => removePaletteColor(i)}
                    />
                  ))}
                  <button
                    type="button"
                    disabled={editColors.length >= MAX_PALETTE_COLORS}
                    className="flex size-8 shrink-0 items-center justify-center border border-dashed rounded-[var(--wp-radius-md)] shadow-[var(--wp-elev-1)] text-lg font-light leading-none transition-colors hover:border-primary/45 hover:bg-primary/8 hover:text-primary disabled:pointer-events-none disabled:opacity-35"
                    style={{ borderColor: "var(--wp-hairline)", color: "var(--wp-text-faint)" }}
                    aria-label="Add palette color"
                    title={
                      editColors.length >= MAX_PALETTE_COLORS
                        ? `At most ${MAX_PALETTE_COLORS} colors`
                        : "Pick a color to add"
                    }
                    onClick={() => openPalettePopoverAdd()}
                  >
                    +
                  </button>
                </div>
              </div>

              {selectedImage.media_type === "web" && (
                <WebWallpaperConfigForm
                  key={selectedImage.id}
                  image={selectedImage as DaemonImage}
                  onUpdated={openDetailFromConfigForm}
                />
              )}

              {/* Tags */}
              <div className="space-y-2">
                <label
                  htmlFor="image-detail-tags"
                  className="text-xs font-semibold uppercase tracking-wide"
                  style={{ color: "var(--wp-text-muted)" }}
                >
                  Tags
                </label>

                {/* Current tags */}
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((tag) => (
                    <span key={tag} className="badge badge-primary gap-1 text-xs">
                      {tag}
                      <button
                        type="button"
                        className="ml-0.5 opacity-70 hover:opacity-100"
                        aria-label={`Remove tag ${tag}`}
                        title={`Remove tag ${tag}`}
                        onClick={() => removeTag(tag)}
                      >
                        &times;
                      </button>
                    </span>
                  ))}
                  {tags.length === 0 && (
                    <span className="text-xs" style={{ color: "var(--wp-text-faint)" }}>
                      No tags yet
                    </span>
                  )}
                </div>

                {/* Tag input */}
                <div className="relative">
                  <input
                    id="image-detail-tags"
                    ref={inputRef}
                    type="text"
                    className="input input-bordered input-sm w-full"
                    placeholder="Add a tag..."
                    value={tagInput}
                    onChange={(e) => {
                      setTagInput(e.target.value);
                      setShowSuggestions(true);
                    }}
                    onKeyDown={handleKeyDown}
                    onFocus={() => setShowSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                  />

                  {/* Autocomplete dropdown */}
                  {showSuggestions && suggestions.length > 0 && (
                    <ul className="absolute left-0 right-0 top-full z-10 mt-1 max-h-40 overflow-y-auto rounded-lg border border-base-300 bg-base-100 shadow-lg">
                      {suggestions.map((s) => (
                        <li key={s}>
                          <button
                            type="button"
                            className="w-full px-3 py-1.5 text-left text-xs hover:bg-base-200"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              addTag(s);
                            }}
                          >
                            {s}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
            {/* Sticky save footer */}
            <div className="shrink-0 border-t border-base-300 px-4 py-3 bg-base-200">
              <button
                type="button"
                className={`btn btn-primary btn-sm w-full ${!hasChanges ? "btn-disabled" : ""}`}
                onClick={handleSave}
                disabled={!hasChanges || saving}
              >
                {saving ? "Saving..." : "Save details"}
              </button>
            </div>
          </div>
        )}
      </div>
      {palettePopover &&
        palettePopoverPosition &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            <button
              type="button"
              className="fixed inset-0 z-[190] cursor-default bg-black/15"
              aria-label="Dismiss color picker"
              onClick={closePalettePopover}
            />
            {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- only stops the press from reaching the sidebar behind it */}
            <div
              role="dialog"
              aria-modal="true"
              tabIndex={-1}
              aria-label={
                palettePopover.mode === "add" ? "Add palette color" : "Edit palette color"
              }
              className="fixed z-[200] border border-base-300 bg-base-100 p-3 shadow-[var(--wp-elev-3)] outline-none rounded-[var(--wp-radius-lg)]"
              style={{
                left: palettePopoverPosition.left,
                top: palettePopoverPosition.top,
                width: PALETTE_POPOVER_PANEL_WIDTH,
              }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="flex w-full justify-center [&_.react-colorful]:w-full">
                <HexColorPicker
                  color={palettePopover.draftHex}
                  onChange={handlePopoverColorChange}
                />
              </div>
              <PalettePopoverColorFields
                draftHex={palettePopover.draftHex}
                onPickHex={handlePopoverColorChange}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm mt-3 w-full"
                onClick={closePalettePopover}
              >
                Close color picker
              </button>
            </div>
          </>,
          document.body,
        )}
    </>
  );
}

export default ImageDetailSidebar;

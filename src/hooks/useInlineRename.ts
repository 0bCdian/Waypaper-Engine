import { useState, useRef, useCallback, type ComponentProps } from "react";

interface UseInlineRenameOpts {
  currentName: string;
  onSubmit: (newName: string) => Promise<void>;
}

export function useInlineRename({ currentName, onSubmit }: UseInlineRenameOpts) {
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameName, setRenameName] = useState("");
  const renameInputRef = useRef<HTMLInputElement>(null);

  const startRename = useCallback(() => {
    setRenameName(currentName);
    setIsRenaming(true);
    requestAnimationFrame(() => renameInputRef.current?.select());
  }, [currentName]);

  const submitRename = useCallback(async () => {
    setIsRenaming(false);
    const trimmed = renameName.trim();
    if (!trimmed || trimmed === currentName) return;
    await onSubmit(trimmed);
  }, [currentName, renameName, onSubmit]);

  const cancelRename = useCallback(() => {
    setIsRenaming(false);
    setRenameName(currentName);
  }, [currentName]);

  const inputProps: ComponentProps<"input"> = {
    ref: renameInputRef,
    type: "text",
    value: renameName,
    onChange: (e) => setRenameName(e.target.value),
    onBlur: () => void submitRename(),
    onKeyDown: (e) => {
      e.stopPropagation();
      if (e.key === "Enter") {
        e.preventDefault();
        e.currentTarget.blur();
      } else if (e.key === "Escape") {
        cancelRename();
      }
    },
  };

  return { isRenaming, startRename, inputProps };
}

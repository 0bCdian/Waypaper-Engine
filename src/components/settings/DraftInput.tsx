import type React from "react";
import { useState } from "react";

type DraftInputProps = Omit<React.ComponentProps<"input">, "value" | "onChange"> & {
  value: string | number;
  onCommit: (value: string) => void;
};

function isAcceptable({ type, validity, step, valueAsNumber }: HTMLInputElement) {
  if (type !== "number") return validity.valid;
  // Not `validity.valid`: `step` is the arrows' increment, and 75 is a fine timeout with a step of 50.
  return (
    !validity.badInput &&
    !validity.valueMissing &&
    !validity.rangeUnderflow &&
    !validity.rangeOverflow &&
    (!Number.isInteger(Number(step || 1)) || Number.isInteger(valueAsNumber))
  );
}

/** Saves on Enter or blur, only a changed and acceptable value; Escape discards. */
export function DraftInput({ value, onCommit, ...props }: DraftInputProps) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = (input: HTMLInputElement) => {
    const changed =
      draft !== null &&
      (typeof value === "number" ? Number(draft) !== value : draft !== String(value));
    if (changed && isAcceptable(input)) onCommit(draft);
    setDraft(null);
  };

  return (
    <input
      {...props}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => commit(e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit(e.currentTarget);
        if (e.key === "Escape" && draft !== null) {
          e.preventDefault();
          setDraft(null);
        }
      }}
    />
  );
}

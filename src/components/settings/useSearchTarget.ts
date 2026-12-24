import { useEffect, useRef } from "react";
import { useSettingsStore } from "@/stores/settingsStore";

const HIGHLIGHT = "color-mix(in oklab, var(--color-primary) 22%, transparent)";

export function useSearchTarget(settingKey: string | undefined) {
  const ref = useRef<HTMLDivElement>(null);
  const isTarget = useSettingsStore(
    (s) => settingKey !== undefined && s.searchTarget === settingKey,
  );

  useEffect(() => {
    const row = ref.current;
    if (!isTarget || !row) return;
    row.scrollIntoView({ block: "center" });
    row.querySelector<HTMLElement>("input, select, button")?.focus({ preventScroll: true });
    row.animate(
      [
        { backgroundColor: HIGHLIGHT, boxShadow: `0 0 0 8px ${HIGHLIGHT}`, offset: 0 },
        { backgroundColor: HIGHLIGHT, boxShadow: `0 0 0 8px ${HIGHLIGHT}`, offset: 0.5 },
        { backgroundColor: "transparent", boxShadow: "0 0 0 8px transparent", offset: 1 },
      ],
      { duration: 1600, easing: "ease-out" },
    );
    useSettingsStore.getState().setSearchTarget(null);
  }, [isTarget]);

  return { ref, isTarget };
}

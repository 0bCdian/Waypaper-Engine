import { create } from "zustand";
import type { ConfigSection } from "@/shared/types/unifiedConfig";
import { writePersistedSettingsSection } from "../utils/settingsNavStorage";

interface SettingsModalState {
  open: boolean;
  openModal: (section?: ConfigSection) => void;
  closeModal: () => void;
}

export const useSettingsModalStore = create<SettingsModalState>((set) => ({
  open: false,
  openModal: (section) => {
    if (section) writePersistedSettingsSection(section);
    set({ open: true });
  },
  closeModal: () => set({ open: false }),
}));

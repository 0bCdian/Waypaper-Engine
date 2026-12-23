import { create } from "zustand";

interface FolderPickerState {
  isOpen: boolean;
  imageIds: number[];
  folderIds: number[];
  open: (imageIds: number[], folderIds?: number[]) => void;
  close: () => void;
}

export const useFolderPickerStore = create<FolderPickerState>()((set) => ({
  isOpen: false,
  imageIds: [],
  folderIds: [],
  open: (imageIds, folderIds = []) => set({ isOpen: true, imageIds, folderIds }),
  close: () => set({ isOpen: false, imageIds: [], folderIds: [] }),
}));

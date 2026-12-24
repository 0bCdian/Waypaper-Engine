import { create } from "zustand";

export type DragType = "image" | "folder" | "playlist-item";

export interface DragSourceData {
  type: DragType;
  imageId?: number;
  folderId?: number;
}

export interface DropTargetData {
  type: "folder" | "playlist" | "breadcrumb" | "gallery";
  folderId?: number | null;
}

export interface DragItem {
  kind: "image" | "folder";
  id: number;
  origin?: { x: number; y: number; width: number };
  picture?: HTMLImageElement | null;
}

export interface DragLanding {
  find: (item: DragItem) => string;
  isAbsorbed?: boolean;
}

interface DragStackState {
  items: DragItem[];
  pointer: { x: number; y: number };
  startedAt: number;
  landing: DragLanding | null;
}

interface DragState {
  isDragging: boolean;
  dragType: DragType | null;
  dragIds: number[];
  insertAt: number | null;
  stack: DragStackState | null;
  isDraggingOut: boolean;

  setDragStart: (
    type: DragType,
    ids: number[],
    items: DragItem[],
    pointer: DragStackState["pointer"],
  ) => void;
  setInsertAt: (insertAt: number | null) => void;
  finish: (landing: DragLanding) => void;
}

export const useDragStore = create<DragState>()((set) => ({
  isDragging: false,
  dragType: null,
  dragIds: [],
  insertAt: null,
  stack: null,
  isDraggingOut: false,

  setDragStart: (type, ids, items, pointer) =>
    set({
      isDragging: true,
      dragType: type,
      dragIds: ids,
      stack: { items, pointer, startedAt: Date.now(), landing: null },
    }),

  setInsertAt: (insertAt) => set((s) => (s.insertAt === insertAt ? s : { insertAt })),

  finish: (landing) =>
    set(({ stack }) => ({
      isDragging: false,
      dragType: null,
      dragIds: [],
      insertAt: null,
      stack: stack && { ...stack, landing },
    })),
}));

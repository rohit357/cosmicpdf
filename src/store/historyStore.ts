import { create } from 'zustand';
import type { PageRevision } from '@/types';

type HistoryEntry =
  | { kind: 'overlay'; pageId: string; before: string | undefined; after: string | undefined }
  | { kind: 'assembly'; before: PageRevision; after: PageRevision };

interface HistoryState {
  undoStack: HistoryEntry[];
  redoStack: HistoryEntry[];
  maxHistory: number;
  recordEdit: (entry: HistoryEntry) => void;
  undo: () => HistoryEntry | null;
  redo: () => HistoryEntry | null;
  clear: () => void;
}

export const useHistoryStore = create<HistoryState>((set, get) => ({
  undoStack: [],
  redoStack: [],
  maxHistory: 50,

  recordEdit: (entry) => {
    if (entry.before === entry.after) return;
    set((state) => ({
      undoStack: [...state.undoStack, entry].slice(-state.maxHistory),
      redoStack: [],
    }));
  },

  undo: () => {
    const state = get();
    const entry = state.undoStack.at(-1);
    if (!entry) return null;
    set({ undoStack: state.undoStack.slice(0, -1), redoStack: [...state.redoStack, entry] });
    return entry;
  },

  redo: () => {
    const state = get();
    const entry = state.redoStack.at(-1);
    if (!entry) return null;
    set({ redoStack: state.redoStack.slice(0, -1), undoStack: [...state.undoStack, entry] });
    return entry;
  },

  clear: () => set({ undoStack: [], redoStack: [] }),
}));

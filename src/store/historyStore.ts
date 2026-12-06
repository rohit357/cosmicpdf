import { create } from 'zustand';

interface PageEdit {
  pageIndex: number;
  before: string | undefined;
  after: string | undefined;
}

interface HistoryState {
  undoStack: PageEdit[];
  redoStack: PageEdit[];
  maxHistory: number;

  recordEdit: (edit: PageEdit) => void;
  undo: () => PageEdit | null;
  redo: () => PageEdit | null;
  canUndo: () => boolean;
  canRedo: () => boolean;
  clear: () => void;
}

export const useHistoryStore = create<HistoryState>((set, get) => ({
  undoStack: [],
  redoStack: [],
  maxHistory: 50,

  recordEdit: (edit) => {
    if (edit.before === edit.after) return;
    set((state) => ({
      undoStack: [...state.undoStack, edit].slice(-state.maxHistory),
      redoStack: [],
    }));
  },

  undo: () => {
    const state = get();
    if (state.undoStack.length === 0) return null;
    const snapshot = state.undoStack[state.undoStack.length - 1];
    set({
      undoStack: state.undoStack.slice(0, -1),
      redoStack: [...state.redoStack, snapshot],
    });
    return snapshot;
  },

  redo: () => {
    const state = get();
    if (state.redoStack.length === 0) return null;
    const snapshot = state.redoStack[state.redoStack.length - 1];
    set({
      redoStack: state.redoStack.slice(0, -1),
      undoStack: [...state.undoStack, snapshot],
    });
    return snapshot;
  },

  canUndo: () => get().undoStack.length > 0,
  canRedo: () => get().redoStack.length > 0,

  clear: () => set({ undoStack: [], redoStack: [] }),
}));

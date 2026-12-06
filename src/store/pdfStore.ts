import { create } from 'zustand';
import type { PDFPageData, PageRevision, WorkingPage } from '@/types';
import { useEditorStore } from './editorStore';
import { useHistoryStore } from './historyStore';
import { useUIStore } from './uiStore';

const pageAssets = new Set<string>();
let lastPageId = 0;

export function createWorkingPage(page: PDFPageData): WorkingPage {
  return { ...page, id: String(++lastPageId) };
}

export function revokePageURLs(pages: readonly PDFPageData[]) {
  for (const page of pages) {
    if (page.imageDataUrl.startsWith('blob:')) URL.revokeObjectURL(page.imageDataUrl);
    if (page.thumbnailDataUrl.startsWith('blob:')) URL.revokeObjectURL(page.thumbnailDataUrl);
  }
}

function registerAssets(pages: readonly PDFPageData[]) {
  for (const page of pages) {
    for (const url of [page.imageDataUrl, page.thumbnailDataUrl]) {
      if (url.startsWith('blob:')) pageAssets.add(url);
    }
  }
}

export function releaseUnusedPageAssets() {
  const { pages, sourcePages } = usePdfStore.getState();
  const { undoStack, redoStack } = useHistoryStore.getState();
  const retained = new Set<string>();
  const retain = (pages: readonly PDFPageData[]) => {
    for (const page of pages) {
      retained.add(page.imageDataUrl);
      retained.add(page.thumbnailDataUrl);
    }
  };
  retain(pages);
  retain(sourcePages);
  for (const entry of [...undoStack, ...redoStack]) {
    if (entry.kind !== 'assembly') continue;
    retain(entry.before.pages);
    retain(entry.after.pages);
  }
  for (const url of pageAssets) {
    if (retained.has(url)) continue;
    URL.revokeObjectURL(url);
    pageAssets.delete(url);
  }
}

interface PDFState {
  sessionId: number;
  fileName: string | null;
  pdfBytes: Uint8Array | null;
  sourcePageCount: number;
  sourcePages: WorkingPage[];
  pageCount: number;
  pages: WorkingPage[];
  canvasStates: Record<string, string>;
  setFile: (name: string, bytes: Uint8Array) => void;
  addPage: (sessionId: number, page: PDFPageData, total: number) => void;
  applyPageRevision: (revision: PageRevision) => void;
  updateCanvasState: (pageId: string, json: string | undefined) => void;
}

const emptyPages: WorkingPage[] = [];
const emptyDocument = {
  fileName: null,
  pdfBytes: null,
  sourcePageCount: 0,
  sourcePages: emptyPages,
  pageCount: 0,
  pages: emptyPages,
  canvasStates: {},
};

export function hasWorkingChanges(state: PDFState) {
  return state.pages !== state.sourcePages || Object.keys(state.canvasStates).length > 0;
}

export const usePdfStore = create<PDFState>((set, get) => ({
  ...emptyDocument,
  sessionId: 0,

  setFile: (fileName, pdfBytes) => {
    const sessionId = get().sessionId + 1;
    useHistoryStore.getState().clear();
    useEditorStore.setState({
      activeTool: 'select',
      canvasPageId: null,
      objects: [],
      selectedIds: [],
      selectionBounds: null,
      selectionBusy: false,
      pendingPlacement: null,
      objectClipboard: null,
      currentPageIndex: 0,
      zoom: 1,
      fitMode: 'page',
    });
    useUIStore.setState({
      viewMode: 'edit', activeSheet: null, sidebarOpen: false,
      propertiesPanelOpen: false, organizerOpen: false, organizerBusy: false,
    });
    set({ ...emptyDocument, sessionId, fileName, pdfBytes });
    pageAssets.forEach((url) => URL.revokeObjectURL(url));
    pageAssets.clear();
  },

  addPage: (sessionId, page, total) => {
    const state = get();
    if (state.sessionId !== sessionId || page.pageIndex !== state.sourcePages.length) {
      revokePageURLs([page]);
      return;
    }
    const pages = [...state.sourcePages, createWorkingPage(page)];
    registerAssets([page]);
    set({ pages, sourcePages: pages, pageCount: total, sourcePageCount: total });
  },

  applyPageRevision: ({ pages, canvasStates, activePageId }) => {
    registerAssets(pages);
    set({ pages, canvasStates, pageCount: pages.length });
    useEditorStore.setState({
      currentPageIndex: Math.max(0, pages.findIndex((page) => page.id === activePageId)),
      pendingPlacement: null,
      selectedIds: [],
      selectionBounds: null,
      selectionBusy: false,
      objects: [],
    });
  },

  updateCanvasState: (pageId, json) =>
    set((state) => {
      const canvasStates = { ...state.canvasStates };
      if (json === undefined) delete canvasStates[pageId];
      else canvasStates[pageId] = json;
      return { canvasStates };
    }),
}));

import { create } from 'zustand';
import type { PDFPageData } from '@/types';
import { useEditorStore } from './editorStore';
import { useHistoryStore } from './historyStore';
import { useUIStore } from './uiStore';

/**
 * Release any blob object URLs held by rendered pages. Page images are created
 * with URL.createObjectURL (see the PDF renderer); revoking them frees the
 * underlying binary when the document is replaced or reset. Data URLs and other
 * schemes are ignored.
 */
function revokePageURLs(pages: PDFPageData[]): void {
  for (const page of pages) {
    if (page.imageDataUrl?.startsWith('blob:')) URL.revokeObjectURL(page.imageDataUrl);
    if (page.thumbnailDataUrl?.startsWith('blob:')) URL.revokeObjectURL(page.thumbnailDataUrl);
  }
}

interface PDFState {
  sessionId: number;
  fileName: string | null;
  pdfBytes: Uint8Array | null;
  pageCount: number;
  pages: PDFPageData[];
  // Per-page fabric.js JSON snapshots
  canvasStates: Record<number, string>;

  setFile: (name: string, bytes: Uint8Array) => void;
  addPage: (sessionId: number, page: PDFPageData, total: number) => void;
  updateCanvasState: (pageIndex: number, json: string | undefined) => void;
  reset: () => void;
}

const emptyDocument = {
  fileName: null,
  pdfBytes: null,
  pageCount: 0,
  pages: [],
  canvasStates: {},
};

function resetDocumentControls() {
  useHistoryStore.getState().clear();
  useEditorStore.setState({
    activeTool: 'select',
    objects: [],
    selectedIds: [],
    selectionBounds: null,
    selectionBusy: false,
    pendingPlacement: null,
    currentPageIndex: 0,
    zoom: 1,
    fitMode: 'page',
  });
  useUIStore.setState({ viewMode: 'edit', activeSheet: null, sidebarOpen: false, propertiesPanelOpen: false });
}

export const usePdfStore = create<PDFState>((set, get) => ({
  ...emptyDocument,
  sessionId: 0,

  setFile: (fileName, pdfBytes) => {
    const previous = get();
    resetDocumentControls();
    set({ ...emptyDocument, sessionId: previous.sessionId + 1, fileName, pdfBytes });
    revokePageURLs(previous.pages);
  },
  addPage: (sessionId, page, total) => {
    const state = get();
    if (state.sessionId !== sessionId || page.pageIndex !== state.pages.length) {
      revokePageURLs([page]);
      return;
    }
    set({ pages: [...state.pages, page], pageCount: total });
  },
  updateCanvasState: (pageIndex, json) =>
    set((state) => {
      const canvasStates = { ...state.canvasStates };
      if (json === undefined) delete canvasStates[pageIndex];
      else canvasStates[pageIndex] = json;
      return { canvasStates };
    }),
  reset: () => {
    const previous = get();
    resetDocumentControls();
    set({ ...emptyDocument, sessionId: previous.sessionId + 1 });
    revokePageURLs(previous.pages);
  },
}));

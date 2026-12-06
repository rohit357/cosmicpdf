import { create } from 'zustand';
import type { ActiveTool, TextAnnotationOptions, DrawingOptions, ShapeOptions, HighlightOptions } from '@/types';

import type { EditorObject, SelectionBounds } from '@/lib/canvas/objectModel';

export interface PendingPlacement {
  dataUrl: string;
  kind: 'Image' | 'Signature';
  opacity: number;
}

interface EditorState {
  activeTool: ActiveTool;
  canvasPageId: string | null;
  objects: EditorObject[];
  selectedIds: string[];
  selectionBounds: SelectionBounds | null;
  selectionBusy: boolean;
  pendingPlacement: PendingPlacement | null;
  objectClipboard: { token: string; objects: ClipboardObject[] } | null;
  keepMarkupTool: boolean;
  currentPageIndex: number;
  zoom: number;
  fitMode: 'width' | 'page' | null;
  textOptions: TextAnnotationOptions;
  drawingOptions: DrawingOptions;
  shapeOptions: ShapeOptions;
  highlightOptions: HighlightOptions;

  setActiveTool: (tool: ActiveTool) => void;
  setCurrentPage: (index: number) => void;
  setZoom: (zoom: number) => void;
  setTextOptions: (options: Partial<TextAnnotationOptions>) => void;
  setDrawingOptions: (options: Partial<DrawingOptions>) => void;
  setShapeOptions: (options: Partial<ShapeOptions>) => void;
  setHighlightOptions: (options: Partial<HighlightOptions>) => void;
}

export type ClipboardObject = import('fabric').SerializedObjectProps & { editorId: string; text?: string };

export const useEditorStore = create<EditorState>((set) => ({
  activeTool: 'select',
  canvasPageId: null,
  objects: [],
  selectedIds: [],
  selectionBounds: null,
  selectionBusy: false,
  pendingPlacement: null,
  objectClipboard: null,
  keepMarkupTool: false,
  currentPageIndex: 0,
  zoom: 1,
  fitMode: 'page',

  textOptions: {
    fontFamily: 'Inter',
    fontSize: 16,
    fontWeight: 'normal',
    fontStyle: 'normal',
    underline: false,
    fill: '#0F172A',
    opacity: 1,
  },

  drawingOptions: {
    color: '#0F172A',
    width: 2,
    opacity: 1,
    brushType: 'pencil',
  },

  shapeOptions: {
    type: 'rectangle',
    fill: 'transparent',
    stroke: '#0F172A',
    strokeWidth: 2,
    strokeDash: 'solid',
    opacity: 1,
  },

  // Defaults match createHighlight()'s own fallbacks, so behavior is unchanged
  // until the user touches a control.
  highlightOptions: {
    color: '#FBBF24',
    opacity: 0.3,
  },

  setActiveTool: (tool) => set({ activeTool: tool }),
  setCurrentPage: (index) => set({ currentPageIndex: index }),
  setZoom: (zoom) => set({ zoom: Math.max(0.05, Math.min(3, zoom)), fitMode: null }),
  setTextOptions: (options) =>
    set((state) => ({ textOptions: { ...state.textOptions, ...options } })),
  setDrawingOptions: (options) =>
    set((state) => ({ drawingOptions: { ...state.drawingOptions, ...options } })),
  setShapeOptions: (options) =>
    set((state) => ({ shapeOptions: { ...state.shapeOptions, ...options } })),
  setHighlightOptions: (options) =>
    set((state) => ({ highlightOptions: { ...state.highlightOptions, ...options } })),
}));

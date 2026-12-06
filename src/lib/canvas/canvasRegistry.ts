// ==========================================
// COSMIC PDF - Active Canvas Registry
// Module-scoped reference to the currently mounted fabric.js canvas.
// Replaces the previous `window.__cosmicPdfCanvas` global so consumers
// (e.g. Toolbar actions) don't reach through the window object.
// ==========================================

import type { Canvas as FabricCanvas, IText } from 'fabric';
import { useEditorStore } from '@/store/editorStore';
import { useHistoryStore } from '@/store/historyStore';
import { usePdfStore } from '@/store/pdfStore';

let activeCanvas: FabricCanvas | null = null;

/** Register the currently mounted editor canvas. Called by the canvas host component. */
export function setActiveCanvas(canvas: FabricCanvas | null): void {
  activeCanvas = canvas;
}

/** Get the currently mounted editor canvas, or null if none is mounted. */
export function getActiveCanvas(): FabricCanvas | null {
  return activeCanvas;
}

export function finishCanvasTextEditing() {
  const object = activeCanvas?.getActiveObject() as IText | undefined;
  if (object?.isEditing) object.exitEditing();
}

export function commitCanvasEdit(canvas: FabricCanvas, sessionId: number, pageIndex: number) {
  const document = usePdfStore.getState();
  if (document.sessionId !== sessionId || useEditorStore.getState().currentPageIndex !== pageIndex ||
      canvas !== activeCanvas) return;

  const before = document.canvasStates[pageIndex];
  const after = canvas.size() > 0 ? JSON.stringify({ objects: canvas.toObject().objects }) : undefined;
  if (before === after) return;

  document.updateCanvasState(pageIndex, after);
  useHistoryStore.getState().recordEdit({ pageIndex, before, after });
}

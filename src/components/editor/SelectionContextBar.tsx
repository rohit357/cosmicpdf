'use client';

import { useCallback } from 'react';
import { useEditorStore } from '@/store/editorStore';
import { usePdfStore } from '@/store/pdfStore';
import { useUIStore } from '@/store/uiStore';
import { commitCanvasEdit, finishCanvasTextEditing, getActiveCanvas } from '@/lib/canvas/canvasRegistry';
import { deleteSelectedObject, duplicateSelectedObject } from '@/lib/canvas/fabricManager';
import { Trash2, Copy, Check } from 'lucide-react';

/**
 * Phone-only (<md) action bar shown while a fabric object is selected.
 * Fills the critical touch gap: without a keyboard there was no way to
 * delete a selected object. Docked above the bottom toolbar — no floating
 * positioning math, no collision with fabric handles.
 *
 * Selection edits share the canvas transaction path.
 */
export default function SelectionContextBar() {
  const selectedElementId = useEditorStore((s) => s.selectedElementId);
  const currentPageIndex = useEditorStore((s) => s.currentPageIndex);
  const viewMode = useUIStore((s) => s.viewMode);

  const sessionId = usePdfStore((s) => s.sessionId);

  const handleDelete = useCallback(() => {
    const canvas = getActiveCanvas();
    if (!canvas) return;
    finishCanvasTextEditing();
    deleteSelectedObject(canvas);
    commitCanvasEdit(canvas, sessionId, currentPageIndex);
  }, [sessionId, currentPageIndex]);

  const handleDuplicate = useCallback(async () => {
    const canvas = getActiveCanvas();
    if (!canvas) return;
    finishCanvasTextEditing();
    if (await duplicateSelectedObject(canvas)) commitCanvasEdit(canvas, sessionId, currentPageIndex);
  }, [sessionId, currentPageIndex]);

  const handleDone = useCallback(() => {
    const canvas = getActiveCanvas();
    if (!canvas) return;
    canvas.discardActiveObject();
    canvas.requestRenderAll();
    // discardActiveObject fires selection:cleared → selectedElementId resets
  }, []);

  if (!selectedElementId || viewMode === 'scroll') return null;

  const actionClass = `
    flex flex-col items-center justify-center gap-0.5 flex-1 h-full min-w-0
    text-[#334155] active:text-[#0F172A] transition-colors
  `;

  return (
    <div
      aria-label="Selection actions"
      role="toolbar"
      className="workspace-mobile-bar flex shrink-0 items-stretch border-t border-[var(--editor-divider)] bg-white md:hidden"
    >
      <button className={actionClass} onClick={handleDelete} aria-label="Delete selected object">
        <Trash2 className="w-4 h-4 text-[var(--editor-danger)]" />
        <span className="text-xs font-medium text-[var(--editor-danger)]">Delete</span>
      </button>
      <button className={actionClass} onClick={handleDuplicate} aria-label="Duplicate selected object">
        <Copy className="w-4 h-4" />
        <span className="text-xs font-medium">Duplicate</span>
      </button>
      {/* NOTE: no "Style" action yet — PropertiesPanel edits tool defaults, not
          the selected object (same on desktop). Adding live object styling is a
          feature, not a re-housing; deferred rather than shipping a dead button. */}
      <button className={actionClass} onClick={handleDone} aria-label="Deselect">
        <Check className="w-4 h-4" />
        <span className="text-xs font-medium">Done</span>
      </button>
    </div>
  );
}

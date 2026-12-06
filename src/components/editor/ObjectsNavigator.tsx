'use client';

import { selectObject } from '@/lib/canvas/canvasRegistry';
import { useEditorStore } from '@/store/editorStore';
import { useUIStore } from '@/store/uiStore';

export default function ObjectsNavigator({ onNavigate }: { onNavigate?: () => void }) {
  const objects = useEditorStore((state) => state.objects);
  const selectedIds = useEditorStore((state) => state.selectedIds);
  const page = useEditorStore((state) => state.currentPageIndex);

  if (!objects.length) return <p className="p-3 text-sm text-[var(--editor-muted)]">No added objects on page {page + 1}.</p>;
  return (
    <ol aria-label={`Objects on page ${page + 1}`} className="grid content-start gap-1 overflow-auto p-2">
      {[...objects].reverse().map((object) => (
        <li key={object.id} data-object-id={object.id}>
          <button type="button" className="workspace-tool min-h-11 w-full truncate rounded px-2 text-left"
            aria-pressed={selectedIds.includes(object.id)} title={object.name} onClick={() => {
              useUIStore.getState().setViewMode('edit');
              useEditorStore.setState({ activeTool: 'select', pendingPlacement: null });
              selectObject(object.id);
              onNavigate?.();
            }}>{object.name}</button>
        </li>
      ))}
    </ol>
  );
}

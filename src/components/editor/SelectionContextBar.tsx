'use client';

import { useLayoutEffect, useRef } from 'react';
import { Bold, Check, Copy, Ellipsis, Palette, Pencil, SlidersHorizontal, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useEditorStore } from '@/store/editorStore';
import { useUIStore } from '@/store/uiStore';
import { commitActiveCanvas, editSelectedText, editSelection, finishCanvasTextEditing, getActiveCanvas, stackSelection } from '@/lib/canvas/canvasRegistry';
import { copyCanvasObjects } from '@/lib/editor/clipboard';
import { useToastStore } from '@/components/ui/ToastProvider';
import { deleteSelectedObject, duplicateSelectedObject } from '@/lib/canvas/fabricManager';
import { openToolPanel } from '@/lib/editor/toolPanels';
import { commonValue } from '@/lib/canvas/objectModel';

const colors = [
  { name: 'Ink', value: '#182431' },
  { name: 'Blue', value: '#15599B' },
  { name: 'Yellow', value: '#FBBF24' },
  { name: 'Red', value: '#A61B26' },
  { name: 'Green', value: '#17643B' },
];

export default function SelectionContextBar({ variant }: { variant: 'desktop' | 'phone' }) {
  const bar = useRef<HTMLDivElement>(null);
  const ids = useEditorStore((state) => state.selectedIds);
  const objects = useEditorStore((state) => state.objects);
  const bounds = useEditorStore((state) => state.selectionBounds);
  const busy = useEditorStore((state) => state.selectionBusy);
  const zoom = useEditorStore((state) => state.zoom);
  const viewMode = useUIStore((state) => state.viewMode);
  const addToast = useToastStore((state) => state.addToast);
  const phone = variant === 'phone';

  useLayoutEffect(() => {
    const element = bar.current;
    const parent = element?.parentElement;
    const viewport = parent?.querySelector('[data-editor-viewport]');
    const canvas = getActiveCanvas();
    if (phone || !bounds || !element || !parent || !viewport || !canvas) return;

    const place = () => {
      if (getActiveCanvas() !== canvas) return;
      const host = parent.getBoundingClientRect();
      const page = canvas.lowerCanvasEl.getBoundingClientRect();
      const width = element.offsetWidth;
      const height = element.offsetHeight;
      const x = page.left - host.left + (bounds.left + bounds.width / 2) * zoom;
      const top = page.top - host.top + bounds.top * zoom;
      const bottom = top + bounds.height * zoom;
      const above = top - height - 8;
      const below = bottom + 8;
      element.style.left = `${Math.max(8, Math.min(host.width - width - 8, x - width / 2))}px`;
      element.style.top = `${above >= 8 && top < host.height ? above : below + height <= host.height && bottom > 0 ? below : 8}px`;
    };

    place();
    const observer = new ResizeObserver(place);
    observer.observe(parent);
    observer.observe(element);
    viewport.addEventListener('scroll', place, { passive: true });
    return () => {
      observer.disconnect();
      viewport.removeEventListener('scroll', place);
    };
  }, [phone, bounds, zoom, busy, viewMode]);

  if (!ids.length || viewMode === 'scroll') return null;
  const selected = objects.filter((object) => ids.includes(object.id));
  const bold = commonValue(selected, 'bold');
  const colorField = commonValue(selected, 'fill') !== undefined ? 'fill'
    : commonValue(selected, 'stroke') !== undefined ? 'stroke' : null;

  const focusDocument = () => document.getElementById('editor-document')?.focus({ preventScroll: true });
  const deselect = () => {
    finishCanvasTextEditing();
    const canvas = getActiveCanvas();
    canvas?.discardActiveObject();
    canvas?.requestRenderAll();
    focusDocument();
  };
  const duplicate = async () => {
    const canvas = getActiveCanvas();
    if (!canvas) return;
    finishCanvasTextEditing();
    if (await duplicateSelectedObject(canvas)) commitActiveCanvas(canvas);
  };
  const remove = () => {
    const canvas = getActiveCanvas();
    if (!canvas) return;
    finishCanvasTextEditing();
    deleteSelectedObject(canvas);
    commitActiveCanvas(canvas);
    focusDocument();
  };

  return (
    <div ref={bar} role="toolbar" aria-label="Selection actions"
      className={phone
        ? 'workspace-mobile-bar flex shrink-0 items-center justify-around border-t border-[var(--editor-divider)] bg-white md:hidden'
        : `absolute z-30 hidden max-w-[calc(100%-1rem)] items-center gap-1 rounded-md border border-[var(--editor-divider)] bg-white p-0.5 shadow-md md:flex ${busy ? 'invisible' : ''}`}>
      {phone && <Button variant="ghost" className="workspace-tool" onClick={deselect} aria-label="Deselect"><Check />Done</Button>}
      {selected.length === 1 && selected[0].kind === 'Text' && !busy && <Button variant="ghost" className="workspace-icon"
        aria-label="Edit selected text" title="Edit text" onClick={editSelectedText}><Pencil aria-hidden="true" /></Button>}
      {bold !== undefined && (
        <Button variant="ghost" className="workspace-icon" aria-label="Bold selected text" title="Bold"
          aria-pressed={bold === null ? 'mixed' : bold} onClick={() => editSelection({ field: 'bold', value: bold !== true })}>
          <Bold aria-hidden="true" />
        </Button>
      )}
      {colorField && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" className="workspace-icon" aria-label="Selection color" title="Selection color" />}><Palette /></DropdownMenuTrigger>
          <DropdownMenuContent side={phone ? 'top' : 'bottom'}>
            {colors.map((color) => (
              <DropdownMenuItem key={color.value} onClick={() => editSelection({ field: colorField, value: color.value })}>
                <span className="size-3 rounded-full" style={{ background: color.value }} />{color.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {!phone && <Button variant="ghost" className="workspace-icon" aria-label="Duplicate selected objects" title="Duplicate" onClick={() => void duplicate()}><Copy /></Button>}
      <Button variant="ghost" data-phone-properties={phone || undefined} data-selection-properties={!phone || undefined}
        className="workspace-tool" onClick={openToolPanel}><SlidersHorizontal aria-hidden="true" />Properties</Button>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" className="workspace-icon" aria-label="More selection actions" title="More selection actions" />}><Ellipsis /></DropdownMenuTrigger>
        <DropdownMenuContent side={phone ? 'top' : 'bottom'} align="end" className="min-w-44">
          {phone && <DropdownMenuItem onClick={() => void duplicate()}><Copy />Duplicate</DropdownMenuItem>}
          {(['Copy', 'Cut'] as const).map((action) => <DropdownMenuItem key={action} disabled={busy} onClick={() => {
            if (copyCanvasObjects(null, action === 'Cut')) addToast({ type: 'success', message: 'Selection copied. Use File → Paste objects.' });
          }}>{action} objects</DropdownMenuItem>)}
          <DropdownMenuItem onClick={() => stackSelection('front')}>Bring to front</DropdownMenuItem>
          <DropdownMenuItem onClick={() => stackSelection('back')}>Send to back</DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={remove}><Trash2 />Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

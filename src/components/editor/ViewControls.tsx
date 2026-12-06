'use client';

import { ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { finishCanvasTextEditing } from '@/lib/canvas/canvasRegistry';
import { DEFAULT_RENDER_SCALE } from '@/lib/pdf/renderer';
import { useEditorStore } from '@/store/editorStore';
import { usePdfStore } from '@/store/pdfStore';
import { useUIStore } from '@/store/uiStore';
import { goToPage } from './PageStrip';

export default function ViewControls() {
  const pageIndex = useEditorStore((state) => state.currentPageIndex);
  const zoom = useEditorStore((state) => state.zoom);
  const fitMode = useEditorStore((state) => state.fitMode);
  const readyCount = usePdfStore((state) => state.pages.length);
  const pageCount = usePdfStore((state) => state.pageCount);
  const viewMode = useUIStore((state) => state.viewMode);
  const isReading = viewMode === 'scroll';

  const fit = (mode: 'width' | 'page') => useEditorStore.setState({ fitMode: mode });

  return (
    <footer aria-label="Document view" className="flex h-9 shrink-0 items-center justify-between gap-1 border-t border-[var(--editor-divider)] bg-white px-2 min-[1200px]:h-8 pointer-coarse:h-11">
      <div className="flex h-full min-w-0 items-center gap-1">
        <Button variant="ghost" className="workspace-icon h-full!" aria-label="Previous page" disabled={pageIndex === 0} onClick={() => goToPage(pageIndex - 1)}><ChevronLeft /></Button>
        <form className="flex items-center gap-1 text-xs tabular-nums" onSubmit={(event) => {
          event.preventDefault();
          const input = event.currentTarget.elements.namedItem('page') as HTMLInputElement;
          goToPage(input.valueAsNumber - 1);
          input.value = String(useEditorStore.getState().currentPageIndex + 1);
        }}>
          <input key={pageIndex} name="page" type="number" aria-label="Go to page"
            min={1} max={readyCount} disabled={!readyCount} defaultValue={pageIndex + 1}
            onBlur={(event) => { event.currentTarget.value = String(pageIndex + 1); }}
            className="w-[3ch] min-w-7 rounded border border-[var(--editor-outline)] px-0.5 py-0.5 text-center text-base md:text-xs [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
          <span aria-label={pageCount ? `of ${pageCount} pages` : 'Page count loading'}>/ {pageCount || '…'}</span>
        </form>
        <Button variant="ghost" className="workspace-icon h-full!" aria-label="Next page" disabled={pageIndex + 1 >= readyCount} onClick={() => goToPage(pageIndex + 1)}><ChevronRight /></Button>
      </div>

      <div className="flex h-full min-w-0 items-center gap-1">
        <Button variant="ghost" className="workspace-tool h-full!" aria-label={isReading ? 'Switch to edit view' : 'Switch to reading view'} onClick={() => {
          finishCanvasTextEditing();
          useUIStore.setState({ activeSheet: null, viewMode: isReading ? 'edit' : 'scroll' });
        }}>{isReading ? 'Edit' : 'Read'}</Button>
        {!isReading && (
          <>
            <Button variant="ghost" className="workspace-tool hidden h-full! min-[520px]:inline-flex" aria-pressed={fitMode === 'width'} onClick={() => fit('width')}>Fit width</Button>
            <Button variant="ghost" className="workspace-tool hidden h-full! min-[520px]:inline-flex" aria-pressed={fitMode === 'page'} onClick={() => fit('page')}>Fit page</Button>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" className="workspace-tool h-full! tabular-nums" aria-label="Zoom options" />}>
                {Math.round(zoom * DEFAULT_RENDER_SCALE * 100)}%<ChevronDown aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="end">
                <DropdownMenuItem onClick={() => fit('width')}>Fit width</DropdownMenuItem>
                <DropdownMenuItem onClick={() => fit('page')}>Fit page</DropdownMenuItem>
                {[50, 75, 100, 125, 150, 200, 300].map((value) => (
                  <DropdownMenuItem key={value} onClick={() => useEditorStore.getState().setZoom(value / (100 * DEFAULT_RENDER_SCALE))}>{value}%</DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </div>
    </footer>
  );
}

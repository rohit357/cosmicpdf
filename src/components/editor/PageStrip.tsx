'use client';

import { useEffect, useRef } from 'react';
import { finishCanvasTextEditing, getActiveCanvas } from '@/lib/canvas/canvasRegistry';
import { useEditorStore } from '@/store/editorStore';
import { usePdfStore } from '@/store/pdfStore';
import { useUIStore } from '@/store/uiStore';
import { Button } from '@/components/ui/button';
import PageThumbnail from './PageThumbnail';

export function goToPage(index: number) {
  const { currentPageIndex, setCurrentPage } = useEditorStore.getState();
  if (index === currentPageIndex || useUIStore.getState().organizerOpen || !usePdfStore.getState().pages[index]) return;
  finishCanvasTextEditing();
  setCurrentPage(index);
}

export default function PageStrip({ onNavigate }: { onNavigate?: () => void }) {
  const pages = usePdfStore((state) => state.pages);
  const ready = usePdfStore((state) => state.sourcePageCount > 0 && state.sourcePages.length === state.sourcePageCount);
  const marks = usePdfStore((state) => state.canvasStates);
  const currentPageIndex = useEditorStore((state) => state.currentPageIndex);
  const organizing = useUIStore((state) => state.organizerOpen);
  const activePage = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activePage.current?.scrollIntoView({ block: 'nearest' });
  }, [currentPageIndex]);

  const openOrganizer = () => {
    finishCanvasTextEditing();
    const canvas = getActiveCanvas();
    canvas?.discardActiveObject();
    canvas?.requestRenderAll();
    useEditorStore.setState({ pendingPlacement: null });
    useUIStore.setState({ activeSheet: null, organizerOpen: true });
  };

  if (!pages.length) return <p className="p-3 text-sm text-[var(--editor-muted)]">Preparing page previews…</p>;

  return (
    <>
      <div className="px-3 pt-2">
        <Button variant="outline" size="sm" className="w-full pointer-coarse:min-h-11" disabled={!ready || organizing} onClick={openOrganizer}>
          Organize pages
        </Button>
      </div>
      <ol className="grid content-start gap-2 overflow-auto p-3">
        {pages.map((page, index) => {
          const active = currentPageIndex === index;
          const pageNumber = index + 1;
          return (
            <li key={page.id}>
              <button
                ref={active ? activePage : undefined}
                type="button"
                className="workspace-tool flex w-full min-w-0 items-center gap-2 rounded p-1 text-left"
                aria-current={active ? 'page' : undefined}
                aria-label={`Page ${pageNumber}`}
                disabled={organizing}
                onClick={() => { goToPage(index); onNavigate?.(); }}
              >
                <PageThumbnail page={page} marks={marks[page.id]}
                  className="h-12 w-[42px] shrink-0 border border-[var(--editor-divider)] bg-white object-contain" />
                <span className="truncate text-sm">Page {pageNumber}
                  {marks[page.id] && <span className="block text-xs text-[var(--editor-muted)]">Has marks</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </>
  );
}

'use client';
/* eslint-disable @next/next/no-img-element -- thumbnails are local PDF blob URLs */

import { useEffect, useRef } from 'react';
import { Trash2 } from 'lucide-react';
import { finishCanvasTextEditing } from '@/lib/canvas/canvasRegistry';
import { deletePages, downloadPDF } from '@/lib/pdf/engine';
import { useEditorStore } from '@/store/editorStore';
import { usePdfStore } from '@/store/pdfStore';
import { useToastStore } from '@/components/ui/ToastProvider';

export function goToPage(index: number) {
  const { currentPageIndex, setCurrentPage } = useEditorStore.getState();
  if (index === currentPageIndex || !usePdfStore.getState().pages[index]) return;
  finishCanvasTextEditing();
  setCurrentPage(index);
}

export default function PageStrip({ onNavigate }: { onNavigate?: () => void }) {
  const pages = usePdfStore((state) => state.pages);
  const pageCount = usePdfStore((state) => state.pageCount);
  const currentPageIndex = useEditorStore((state) => state.currentPageIndex);
  const activePage = useRef<HTMLButtonElement>(null);
  const addToast = useToastStore((state) => state.addToast);

  useEffect(() => {
    activePage.current?.scrollIntoView({ block: 'nearest' });
  }, [currentPageIndex]);

  const downloadWithoutPage = async (index: number) => {
    const { pdfBytes, sessionId, fileName } = usePdfStore.getState();
    if (!pdfBytes || pageCount <= 1) return;
    try {
      const result = await deletePages(pdfBytes, [index]);
      if (usePdfStore.getState().sessionId !== sessionId) return;
      downloadPDF(result, `${fileName?.replace(/\.pdf$/i, '') || 'document'}-page-removed.pdf`);
      addToast({ type: 'success', message: `Download started for an original-PDF copy without page ${index + 1}.` });
    } catch {
      addToast({ type: 'error', message: 'Couldn’t create a PDF copy without this page.' });
    }
  };

  if (!pages.length) return <p className="p-3 text-sm text-[var(--editor-muted)]">Preparing page previews…</p>;

  return (
    <ol className="grid content-start gap-2 overflow-auto p-3">
      {pages.map((page) => {
        const active = currentPageIndex === page.pageIndex;
        const pageNumber = page.pageIndex + 1;
        return (
          <li key={page.pageIndex} className="flex min-w-0 items-center gap-1 rounded px-1">
            <button
              ref={active ? activePage : undefined}
              type="button"
              className="workspace-tool flex min-w-0 flex-1 items-center gap-2 rounded p-1 text-left"
              aria-current={active ? 'page' : undefined}
              aria-label={`Page ${pageNumber}`}
              onClick={() => { goToPage(page.pageIndex); onNavigate?.(); }}
            >
              <img src={page.thumbnailDataUrl} alt="" loading="lazy" width={42} className="h-12 shrink-0 border border-[var(--editor-divider)] bg-white object-contain" />
              <span className="truncate text-sm">Page {pageNumber}</span>
            </button>
            {pageCount > 1 && (
              <button type="button" className="workspace-icon shrink-0 text-[var(--editor-danger)]"
                title={`Download an original-PDF copy without page ${pageNumber} or any editor marks`}
                aria-label={`Download an original-PDF copy without page ${pageNumber} or any editor marks`}
                onClick={() => { void downloadWithoutPage(page.pageIndex); }}>
                <Trash2 aria-hidden="true" />
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}

'use client';
/* eslint-disable @next/next/no-img-element -- page previews are local blob URLs */

import { useEffect, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { usePdfStore } from '@/store/pdfStore';
import { useEditorStore } from '@/store/editorStore';
import { useUIStore } from '@/store/uiStore';
import { compositePage } from '@/lib/canvas/composite';
import type { WorkingPage } from '@/types';

function ReadingPage({ page, index, total, current, marks, onEdit }: {
  page: WorkingPage;
  index: number;
  total: number;
  current: boolean;
  marks?: string;
  onEdit: () => void;
}) {
  const frame = useRef<HTMLButtonElement>(null);
  const [windowId, setWindowId] = useState(0);
  const [visible, setVisible] = useState(false);
  const [composited, setComposited] = useState<{ page: WorkingPage; marks: string; windowId: number; url: string }>();

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setWindowId((id) => id + 1);
      setVisible(entry.isIntersecting);
    }, { root: element.closest('[data-reading-scrollport]'), rootMargin: '320px 0px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !marks) return;
    let released = false;
    let owned: string | undefined;
    void compositePage(page, marks, { maxEdge: 1280 }).then((url) => {
      if (released) URL.revokeObjectURL(url);
      else {
        owned = url;
        setComposited({ page, marks, windowId, url });
      }
    }).catch(() => {
      // The plain page remains available if its overlay could not be prepared.
    });
    return () => {
      released = true;
      if (owned) URL.revokeObjectURL(owned);
    };
  }, [marks, page, visible, windowId]);

  const source = composited?.page === page && composited.marks === marks && composited.windowId === windowId
    ? composited.url : page.imageDataUrl;
  return (
    <div data-reading-page={index} className="w-full max-w-[820px]">
      <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-[var(--editor-muted)]">
        <span>Page {index + 1} / {total}</span>
        <button onClick={onEdit} className="workspace-tool inline-flex items-center gap-1 rounded-md px-2 py-1"
          title="Edit this page">
          <Pencil className="size-3" /> Edit
        </button>
      </div>
      <button ref={frame} onClick={onEdit} title={`Edit page ${index + 1}`}
        aria-label={`Edit page ${index + 1}`}
        className={`block w-full overflow-hidden rounded-lg bg-white shadow-sm ${current ? 'ring-2 ring-[var(--editor-primary)] ring-offset-2' : ''}`}
        style={{ aspectRatio: page.width / page.height }}>
        {visible && <img src={source} alt={`Page ${index + 1}`} className="h-full w-full object-contain" draggable={false} />}
      </button>
    </div>
  );
}

export default function ScrollView() {
  const pages = usePdfStore((s) => s.pages);
  const canvasStates = usePdfStore((s) => s.canvasStates);
  const currentPageIndex = useEditorStore((s) => s.currentPageIndex);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scrollport = container.current;
    const target = scrollport?.querySelector<HTMLElement>(`[data-reading-page="${currentPageIndex}"]`);
    if (scrollport && target) scrollport.scrollTop = target.offsetTop;
  }, [currentPageIndex]);

  if (!pages.length) return <p className="p-4 text-center">No pages to display.</p>;
  return (
    <div ref={container} data-reading-scrollport className="relative flex-1 overflow-auto bg-[var(--editor-canvas)] py-6">
      <div className="mx-auto flex flex-col items-center gap-6 px-4">
        {pages.map((page, index) => (
          <ReadingPage key={page.id} page={page} marks={canvasStates[page.id]} index={index} total={pages.length}
            current={index === currentPageIndex} onEdit={() => {
              useEditorStore.getState().setCurrentPage(index);
              useUIStore.getState().setViewMode('edit');
            }} />
        ))}
      </div>
    </div>
  );
}

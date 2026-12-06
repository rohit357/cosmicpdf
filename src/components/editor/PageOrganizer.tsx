'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, FilePlus, RotateCcw, RotateCw, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import PageThumbnail from './PageThumbnail';
import {
  capturePageRevision, commitPageRevision, createBlankPage, deleteWorkingPages,
  discardCreatedPages, importWorkingPages, insertWorkingPages, movePages, rotateWorkingPages,
} from '@/lib/editor/pageAssembly';
import { downloadPDF } from '@/lib/pdf/engine';
import { useEditorStore } from '@/store/editorStore';
import { usePdfStore } from '@/store/pdfStore';
import { useUIStore } from '@/store/uiStore';
import { useToastStore } from '@/components/ui/ToastProvider';
import type { PageRevision, WorkingPage } from '@/types';

type PageOperation = (revision: PageRevision, signal: AbortSignal, created: WorkingPage[]) => PageRevision | null |
  Promise<PageRevision | null>;

export default function PageOrganizer({ onDone }: { onDone: (pageId?: string) => void }) {
  const pages = usePdfStore((state) => state.pages);
  const marks = usePdfStore((state) => state.canvasStates);
  const name = usePdfStore((state) => state.fileName);
  const currentIndex = useEditorStore((state) => state.currentPageIndex);
  const busy = useUIStore((state) => state.organizerBusy);
  const addToast = useToastStore((state) => state.addToast);

  const [checked, setChecked] = useState(() => new Set(pages[currentIndex] ? [pages[currentIndex].id] : []));
  const [destination, setDestination] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const rangeAnchor = useRef<string | null>(null);
  const dragSelection = useRef<Set<string> | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const job = useRef<AbortController | null>(null);

  const selected = new Set(pages.filter((page) => checked.has(page.id)).map((page) => page.id));
  const targets = pages.filter((page) => !selected.has(page.id));
  const target = targets.some((page) => page.id === destination) ? destination : targets[0]?.id;
  const insertAfter = selected.size === 1 ? pages.find((page) => selected.has(page.id)) : pages[currentIndex];

  useEffect(() => {
    heading.current?.focus();
    return () => job.current?.abort();
  }, []);

  const run = async (label: string, operation: PageOperation) => {
    const before = capturePageRevision(useEditorStore.getState().currentPageIndex);
    if (job.current || !before) return;
    const sessionId = usePdfStore.getState().sessionId;
    const controller = new AbortController();
    const created: WorkingPage[] = [];
    const isCurrent = () => usePdfStore.getState().sessionId === sessionId;
    let adopted = false;
    job.current = controller;
    useUIStore.setState({ organizerBusy: true });
    setError('');
    setMessage(label);
    try {
      const after = await operation(before, controller.signal, created);
      controller.signal.throwIfAborted();
      if (after && after !== before) {
        adopted = commitPageRevision(sessionId, before, after);
        if (!adopted) throw new Error('The document changed. Try again.');
      }
    } catch (error) {
      if (!controller.signal.aborted && isCurrent()) {
        setError(error instanceof Error ? error.message : 'The page operation failed.');
      }
    } finally {
      if (!adopted) discardCreatedPages(created);
      job.current = null;
      if (isCurrent()) useUIStore.setState({ organizerBusy: false });
      if (!controller.signal.aborted) setMessage('');
    }
  };

  const toggle = (id: string, index: number, range: boolean) => {
    const anchor = range ? pages.findIndex((page) => page.id === rangeAnchor.current) : -1;
    setChecked((previous) => {
      const next = new Set(previous);
      if (anchor >= 0) {
        const start = Math.min(anchor, index);
        const end = Math.max(anchor, index);
        for (const page of pages.slice(start, end + 1)) next.add(page.id);
      } else if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    if (anchor < 0) rangeAnchor.current = id;
  };

  const extract = () => run('Preparing the selected pages…', async (revision, signal) => {
    const exportPages = revision.pages.filter((page) => selected.has(page.id));
    const { exportFlattenedPDF } = await import('@/lib/pdf/exporter');
    const output = await exportFlattenedPDF(exportPages, revision.canvasStates, exportPages.length, signal);
    signal.throwIfAborted();
    downloadPDF(output, `${name?.replace(/\.pdf$/i, '') || 'document'}-selected-pages.pdf`);
    addToast({ type: 'success', message: 'Flattened copy download started.' });
    return null;
  });

  return (
    <section aria-labelledby="page-organizer-heading" className="flex min-h-0 flex-1 flex-col bg-[var(--editor-canvas)]">
      <header className="shrink-0 border-b border-[var(--editor-divider)] bg-white px-3 py-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 id="page-organizer-heading" ref={heading} tabIndex={-1} className="text-base font-semibold">Organize pages</h2>
            <p role="status" className="text-xs text-[var(--editor-muted)]">
              {message || `${selected.size} selected · ${pages.length} pages`}
            </p>
          </div>
          <Button variant="outline" disabled={busy} onClick={() => onDone()}>Done</Button>
        </div>
        <p className="mt-1 text-xs text-[var(--editor-muted)]">
          Changes apply to this tab. Export and Extract create flattened copies with your visible marks. Insert adds after the selected or current page.
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-1 sm:gap-2">
          <Button variant="ghost" size="sm" disabled={busy || !selected.size}
            onClick={() => void run('Rotating pages…', (revision, signal, created) => rotateWorkingPages(revision, selected, true, signal, created))}>
            <RotateCw aria-hidden="true" />Rotate clockwise
          </Button>
          <Button variant="ghost" size="sm" disabled={busy || !selected.size}
            onClick={() => void run('Rotating pages…', (revision, signal, created) => rotateWorkingPages(revision, selected, false, signal, created))}>
            <RotateCcw aria-hidden="true" />Rotate counterclockwise
          </Button>
          <Button variant="ghost" size="sm" disabled={busy || !selected.size} onClick={() => void extract()}>
            <Download aria-hidden="true" />Extract flattened copy
          </Button>
          <Button variant="ghost" size="sm" disabled={busy || !selected.size || selected.size >= pages.length}
            onClick={() => void run('Deleting pages…', (revision) => deleteWorkingPages(revision, selected))}>
            <Trash2 aria-hidden="true" />Delete selected
          </Button>
          <Button variant="ghost" size="sm" disabled={busy || !insertAfter} onClick={() => {
            if (!insertAfter) return;
            void run('Creating a blank page…', async (revision, _signal, created) => {
              created.push(await createBlankPage(insertAfter));
              return insertWorkingPages(revision, created, insertAfter.id);
            });
          }}><FilePlus aria-hidden="true" />Insert blank</Button>
          <input ref={fileInput} type="file" accept="application/pdf,.pdf" aria-label="PDF to insert" hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file || !insertAfter) return;
              void run('Preparing imported pages…', async (revision, signal, created) => {
                await importWorkingPages(file, signal, created);
                return insertWorkingPages(revision, created, insertAfter.id);
              });
            }} />
          <Button variant="ghost" size="sm" disabled={busy || !insertAfter} onClick={() => fileInput.current?.click()}>
            <Upload aria-hidden="true" />Insert PDF
          </Button>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          <label className="flex items-center gap-1 text-sm">
            Destination
            <select aria-label="Destination page" value={target ?? ''} disabled={busy || !selected.size || !target}
              className="rounded border border-[var(--editor-divider)] p-1 text-base sm:text-sm"
              onChange={(event) => setDestination(event.target.value)}>
              {!target && <option value="">No page</option>}
              {targets.map((page) => <option key={page.id} value={page.id}>Page {pages.indexOf(page) + 1}</option>)}
            </select>
          </label>
          {(['before', 'after'] as const).map((side) => (
            <Button key={side} variant="outline" size="sm" disabled={busy || !selected.size || !target} onClick={() => {
              if (target) void run('Moving pages…', (revision) => movePages(revision, selected, target, side === 'after'));
            }}>Move {side}</Button>
          ))}
          <Button variant="ghost" size="sm" disabled={busy || selected.size !== 1} onClick={() => onDone([...selected][0])}>
            Edit selected page
          </Button>
          <Button variant="ghost" size="sm" disabled={busy || selected.size === pages.length} onClick={() => setChecked(new Set(pages.map((page) => page.id)))}>
            Select all
          </Button>
          <Button variant="ghost" size="sm" disabled={busy || !selected.size} onClick={() => {
            rangeAnchor.current = null;
            setChecked(new Set());
          }}>Clear page selection</Button>
        </div>
        {error && <p role="alert" className="mt-1 text-sm text-[var(--editor-danger)]">{error}</p>}
      </header>

      <ol aria-label="Working document pages" aria-busy={busy}
        className="grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(112px,1fr))] content-start gap-2 overflow-auto p-3 sm:gap-3">
        {pages.map((page, index) => (
          <li key={page.id} className="min-w-0" onDragOver={(event) => {
            if (dragSelection.current && !dragSelection.current.has(page.id)) event.preventDefault();
          }} onDrop={(event) => {
            const ids = dragSelection.current;
            dragSelection.current = null;
            if (!ids) return;
            event.preventDefault();
            void run('Moving pages…', (revision) => movePages(revision, ids, page.id, false));
          }}>
            <button type="button" aria-label={`Select page ${index + 1}`} aria-pressed={selected.has(page.id)}
              disabled={busy} draggable={!busy}
              onDragStart={(event) => {
                const ids = selected.has(page.id) ? selected : new Set([page.id]);
                dragSelection.current = ids;
                setChecked(ids);
                event.dataTransfer.setData('text/plain', page.id);
                event.dataTransfer.effectAllowed = 'move';
              }}
              onDragEnd={() => { dragSelection.current = null; }}
              onClick={(event) => toggle(page.id, index, event.shiftKey)}
              className="workspace-tool flex w-full flex-col items-center gap-1 rounded-md border border-[var(--editor-divider)] bg-white px-2 py-2">
              <PageThumbnail page={page} marks={marks[page.id]}
                className="h-auto max-h-28 w-auto max-w-full rounded-sm border border-[var(--editor-divider)] object-fill" />
              <span>Page {index + 1}</span>
              {marks[page.id] && <span className="text-xs">Has marks</span>}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

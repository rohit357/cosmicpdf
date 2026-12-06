'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useEditorStore } from '@/store/editorStore';
import { usePdfStore } from '@/store/pdfStore';
import { useToastStore } from '@/components/ui/ToastProvider';
import { indexPDFText, type TextRun } from '@/lib/pdf/textIndex';
import { getReviewData, readOverlayObjects } from '@/lib/pdf/nativeReview';
import { addReviewNote, markTextRun, setNoteResolved } from '@/lib/editor/reviewCommands';
import { describeFormFields, type FormFieldDescription, type FormValue } from '@/lib/pdf/formFields';
import { exportSourcePDF, loadSourceDocument } from '@/lib/pdf/sourceExport';
import { downloadPDF } from '@/lib/pdf/engine';
import { goToPage } from './PageStrip';
import { capturePageRevision, commitPageRevision } from '@/lib/editor/pageAssembly';
import { decoratePages } from '@/lib/editor/pageDecorations';
import { selectTool } from '@/lib/editor/toolPanels';

export type Workflow = 'find' | 'review' | 'form' | 'decorate';

export default function DocumentWorkflow({ workflow, onClose }: { workflow: Workflow; onClose: () => void }) {
  const title = workflow === 'find' ? 'Find in PDF' : workflow === 'review' ? 'Review notes' : workflow === 'form' ? 'Fill form' : 'Headers, footers and watermark';
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[85dvh] overflow-auto sm:max-w-lg">
        <DialogTitle>{title}</DialogTitle>
        {workflow === 'find' ? <Find /> : workflow === 'review' ? <Review /> : workflow === 'form' ? <FillForm /> : <Decorate onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function Find() {
  const bytes = usePdfStore((state) => state.pdfBytes);
  const originals = usePdfStore((state) => state.sourcePages);
  const pages = usePdfStore((state) => state.pages);
  const activeId = useEditorStore((state) => state.canvasPageId);
  const addToast = useToastStore((state) => state.addToast);
  const [controller] = useState(() => new AbortController());
  const [runs, setRuns] = useState<TextRun[]>([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('Indexing document text…');
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    if (!bytes) return;
    const { signal } = controller;
    void indexPDFText(bytes, signal, (next, done, total) => {
      setRuns((before) => next.length ? [...before, ...next] : before);
      setStatus(`Indexed ${done} of ${total} source pages.`);
    }).catch(() => {
      if (!signal.aborted) setStatus('Could not index all document text.');
    }).finally(() => { if (!signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [bytes, controller]);

  const normalized = query.trim().normalize('NFKC').toLowerCase();
  const hits = useMemo(() => {
    if (!normalized) return [];
    const positions = new Map(pages.map((page, index) => [page.id, index]));
    return runs.flatMap((run) => {
      const source = originals[run.pageIndex];
      const index = source ? positions.get(source.id) : undefined;
      return source && index !== undefined && run.text.normalize('NFKC').toLowerCase().includes(normalized)
        ? [{ run, source, page: pages[index], index }] : [];
    }).sort((left, right) => left.index - right.index);
  }, [normalized, runs, originals, pages]);

  return (
    <>
      <DialogDescription>Searches text runs on original pages still in this document. Scans need a text layer. Added text and imported pages are outside this search.</DialogDescription>
      <label className="grid gap-1 text-sm">Find text
        <input autoFocus type="search" value={query} onChange={(event) => setQuery(event.currentTarget.value)}
          className="rounded border p-2 text-base" />
      </label>
      <div className="flex items-center justify-between gap-2 text-sm">
        <p role="status">{status}{normalized && ` ${hits.length} matches.`}</p>
        {busy && <Button size="sm" variant="outline" onClick={() => {
          controller.abort(); setBusy(false); setStatus('Indexing canceled. Showing indexed pages.');
        }}>Cancel indexing</Button>}
      </div>
      {normalized && !busy && !hits.length && <p>No matching text runs.</p>}
      {hits.length > 100 && <p className="text-sm">Showing the first 100 matches. Refine the query for fewer results.</p>}
      <ol className="grid gap-2">
        {hits.slice(0, 100).map(({ run, source, page, index }, position) => (
          <li key={`${page.id}-${position}`} className="grid gap-1 rounded border p-2">
            <p dir="auto" className="whitespace-pre-wrap break-words">{run.text}</p>
            <div className="flex flex-wrap gap-1">
              <Button variant="outline" size="sm" onClick={() => { selectTool('select'); goToPage(index); }}>Go to page {index + 1}</Button>
              {page.id === activeId && run.canMark && (['Highlight', 'Underline'] as const).map((kind) => (
                <Button key={kind} variant="ghost" size="sm" onClick={async () => {
                  selectTool('select');
                  if (await markTextRun(run, page, source, kind)) addToast({ type: 'success', message: `${kind} added on page ${index + 1}.` });
                }}>{kind} run</Button>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

function Review() {
  const pages = usePdfStore((state) => state.pages);
  const states = usePdfStore((state) => state.canvasStates);
  const activeId = useEditorStore((state) => state.canvasPageId);
  const activeIndex = useEditorStore((state) => state.currentPageIndex);
  const [draft, setDraft] = useState('');
  const notes = pages.flatMap((page, index) => readOverlayObjects(states[page.id]).flatMap((object) => {
    const data = getReviewData(object);
    return data?.kind === 'Text' ? [{ data, page, index, id: String(object.editorId) }] : [];
  }));

  return (
    <>
      <DialogDescription>Add a note at the center of the visible page. Review export prefixes resolved note text with “Resolved:”.</DialogDescription>
      <label className="grid gap-1 text-sm">New note
        <textarea rows={2} value={draft} maxLength={2000} onChange={(event) => setDraft(event.currentTarget.value)}
          className="rounded border p-2 text-base" />
      </label>
      <Button size="sm" disabled={!activeId || !draft.trim()} onClick={async () => {
        selectTool('select');
        if (await addReviewNote(draft.trim())) setDraft('');
      }}>Add note on page {activeIndex + 1}</Button>
      {!notes.length && <p className="text-sm">No notes in this document.</p>}
      <ol className="grid gap-2">
        {notes.map(({ data, page, index, id }) => (
          <li key={id} className="grid gap-1 rounded border p-2">
            <p className="text-xs font-semibold">{data.resolved ? 'Resolved' : 'Open'} · Page {index + 1}</p>
            <p dir="auto" className="whitespace-pre-wrap break-words">{data.text}</p>
            <div className="flex flex-wrap gap-1">
              <Button variant="outline" size="sm" onClick={() => { selectTool('select'); goToPage(index); }}>Go to page {index + 1}</Button>
              <Button variant="ghost" size="sm" disabled={activeId !== page.id}
                onClick={() => setNoteResolved(id, !data.resolved)}>{data.resolved ? 'Reopen' : 'Resolve'}</Button>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

function FillForm() {
  const [fields, setFields] = useState<FormFieldDescription[]>([]);
  const [values, setValues] = useState<Record<string, FormValue>>({});
  const [status, setStatus] = useState('Checking form fields…');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [controller] = useState(() => new AbortController());

  useEffect(() => {
    const { signal } = controller;
    const state = usePdfStore.getState();
    const load = async () => {
      if (!state.pdfBytes || state.pages !== state.sourcePages || !state.pageCount || state.pages.length !== state.pageCount) {
        throw new Error('Form filling requires the original, fully loaded page sequence.');
      }
      const { document } = await loadSourceDocument(state.pdfBytes, state.pages);
      if (signal.aborted) return;
      const available = describeFormFields(document);
      setFields(available);
      setValues(Object.fromEntries(available.map((field) => [field.name, field.value])));
      setStatus(available.length ? '' : 'No supported editable form fields were found.');
    };
    void load().catch((error) => { if (!signal.aborted) setStatus(error.message); });
    return () => controller.abort();
  }, [controller]);

  const save = async () => {
    const state = usePdfStore.getState();
    if (!state.pdfBytes || state.pages !== state.sourcePages) return;
    setSaving(true);
    setError('');
    try {
      const updated = Object.fromEntries(fields.filter((field) => values[field.name] !== field.value)
        .map((field) => [field.name, values[field.name]]));
      const missing = fields.find((field) => field.required && !values[field.name]);
      if (missing) throw new Error(`Complete the required field “${missing.name}”.`);
      const bytes = await exportSourcePDF(state.pdfBytes, state.pages, state.canvasStates, controller.signal, { fields: updated });
      if (!controller.signal.aborted && usePdfStore.getState().sessionId === state.sessionId) {
        downloadPDF(bytes, `${state.fileName?.replace(/\.pdf$/i, '') || 'document'}-filled.pdf`);
        setStatus('Filled copy download started.');
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Could not export the form.');
    } finally {
      if (!controller.signal.aborted) setSaving(false);
    }
  };

  return (
    <>
      <DialogDescription>Fill supported AcroForm fields and download an interactive copy. Field edits appear in the copy. Closing this dialog discards these draft values.</DialogDescription>
      {status && <p role="status" className="text-sm">{status}</p>}
      {error && <p role="alert" className="text-sm text-[var(--editor-danger)]">{error}</p>}
      {fields.length > 0 && (
        <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          {fields.map((field) => {
            const label = `${field.name}${field.required ? ' (required)' : ''}`;
            const value = values[field.name];
            return (
              <label className="grid gap-1 text-sm" key={field.name}>
                {label}
                {field.kind === 'checkbox' ? (
                  <input type="checkbox" checked={value === true} onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    setValues((previous) => ({ ...previous, [field.name]: checked }));
                  }} />
                ) : field.kind === 'text' ? (
                  <input className="rounded border p-2 text-base" value={String(value ?? '')} maxLength={field.maxLength}
                    onChange={(event) => {
                      const next = event.currentTarget.value;
                      setValues((previous) => ({ ...previous, [field.name]: next }));
                    }} />
                ) : (
                  <select className="rounded border p-2 text-base" value={String(value ?? '')} onChange={(event) => {
                    const next = event.currentTarget.value;
                    setValues((previous) => ({ ...previous, [field.name]: next }));
                  }}>
                    <option value="">Choose…</option>
                    {field.options.map((option) => <option key={option} value={option}>{option}</option>)}
                  </select>
                )}
              </label>
            );
          })}
          <Button type="submit" disabled={saving}>{saving ? 'Preparing copy…' : 'Download filled copy'}</Button>
        </form>
      )}
    </>
  );
}


function Decorate({ onClose }: { onClose: () => void }) {
  const count = usePdfStore((state) => state.pageCount);
  const ready = usePdfStore((state) => state.sourcePageCount > 0 && state.sourcePageCount === state.sourcePages.length);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [controller] = useState(() => new AbortController());
  useEffect(() => () => controller.abort(), [controller]);

  return (
    <>
      <DialogDescription>Add editable text overlays to a range. Page numbers use current document order. The range is one undo step.</DialogDescription>
      {!ready && <p role="status">Wait until the document has finished loading.</p>}
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <form className="grid gap-2" onSubmit={async (event) => {
        event.preventDefault();
        if (busy || !ready) return;
        const fields = new FormData(event.currentTarget);
        const from = Number(fields.get('from'));
        const to = Number(fields.get('to'));
        const header = String(fields.get('header') ?? '').trim();
        const footer = String(fields.get('footer') ?? '').trim();
        const watermark = String(fields.get('watermark') ?? '').trim();
        const numberPages = fields.has('numbers');
        if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > count || from > to) {
          setError('Choose a valid page range.');
          return;
        }
        if (!header && !footer && !watermark && !numberPages) {
          setError('Enter text or choose page numbers.');
          return;
        }
        const session = usePdfStore.getState().sessionId;
        const before = capturePageRevision(useEditorStore.getState().currentPageIndex);
        if (!before) return;
        setBusy(true);
        setError('');
        try {
          const after = await decoratePages(before, { from, to, header, footer, watermark, numberPages });
          if (controller.signal.aborted) return;
          if (!commitPageRevision(session, before, after)) throw new Error('The document changed. Try again.');
          onClose();
        } catch (error) {
          if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Could not add page overlays.');
        } finally {
          if (!controller.signal.aborted) setBusy(false);
        }
      }}>
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-sm">From page<input name="from" type="number" min={1} max={count} defaultValue={1} required className="rounded border p-2 text-base" /></label>
          <label className="grid gap-1 text-sm">To page<input name="to" type="number" min={1} max={count} defaultValue={count} required className="rounded border p-2 text-base" /></label>
        </div>
        {['Header', 'Footer', 'Watermark'].map((label) => <label key={label} className="grid gap-1 text-sm">
          {label}<input name={label.toLowerCase()} maxLength={180} className="rounded border p-2 text-base" />
        </label>)}
        <label className="flex gap-2 text-sm"><input name="numbers" type="checkbox" />Add page numbers</label>
        <Button type="submit" disabled={!ready || busy}>Apply page overlays</Button>
      </form>
    </>
  );
}

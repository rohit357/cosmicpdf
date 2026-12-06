'use client';

import { useEffect, useRef, useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { hasWorkingChanges, releaseUnusedPageAssets, usePdfStore } from '@/store/pdfStore';
import { useEditorStore } from '@/store/editorStore';
import { useHistoryStore } from '@/store/historyStore';
import { useUIStore } from '@/store/uiStore';
import { useToastStore } from '@/components/ui/ToastProvider';
import { ToastContainer } from '@/components/ui/toast-container';
import { renderPDFProgressive } from '@/lib/pdf/renderer';
import { downloadPDF } from '@/lib/pdf/engine';
import dynamic from 'next/dynamic';
import type { Canvas as FabricCanvas } from 'fabric';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog';
import { finishCanvasTextEditing } from '@/lib/canvas/canvasRegistry';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { tools } from '@/lib/editor/toolPanels';
import TaskToolbar from '@/components/editor/TaskToolbar';
import ViewControls from '@/components/editor/ViewControls';
import ObjectInspector from '@/components/editor/ObjectInspector';
import PageOrganizer from '@/components/editor/PageOrganizer';
import { X } from 'lucide-react';
import type { Workflow } from '@/components/editor/DocumentWorkflow';

// Dynamically import heavy UI components
const DocumentWorkflow = dynamic(() => import('@/components/editor/DocumentWorkflow'), { ssr: false });
const Sidebar = dynamic(() => import('@/components/editor/Sidebar'), { ssr: false });
const Toolbar = dynamic(() => import('@/components/editor/Toolbar'), { ssr: false });
const CanvasEditor = dynamic(() => import('@/components/editor/Canvas'), { ssr: false });
const BottomToolbar = dynamic(() => import('@/components/editor/BottomToolbar'), { ssr: false });
const SelectionContextBar = dynamic(() => import('@/components/editor/SelectionContextBar'), { ssr: false });
const PropertiesPanel = dynamic(() => import('@/components/editor/PropertiesPanel'), { ssr: false });
const SignaturePad = dynamic(() => import('@/components/tools/SignaturePad'), { ssr: false });
const ImageStamp = dynamic(() => import('@/components/tools/ImageStamp'), { ssr: false });
const ScrollView = dynamic(() => import('@/components/editor/ScrollView'), { ssr: false });

export default function EditorPage() {
  const router = useRouter();
  const sessionId = usePdfStore((s) => s.sessionId);
  const pdfBytes = usePdfStore((s) => s.pdfBytes);

  useEffect(() => {
    if (!pdfBytes) router.push('/');
  }, [pdfBytes, router]);

  return pdfBytes && <EditorSession key={sessionId} sessionId={sessionId} pdfBytes={pdfBytes} />;
}

function EditorSession({ sessionId, pdfBytes }: { sessionId: number; pdfBytes: Uint8Array }) {
  const canvasRef = useRef<FabricCanvas | null>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const viewport = window.visualViewport;
    const workspace = workspaceRef.current;
    if (!viewport || !workspace) return;

    const update = () => {
      const focused = document.activeElement;
      const editing = focused instanceof HTMLElement &&
        (focused.matches('input, textarea') || focused.isContentEditable);
      const keyboard = editing && Math.abs(viewport.scale - 1) < 0.01 &&
        window.innerHeight - viewport.height > 80;
      workspace.toggleAttribute('data-editor-keyboard', keyboard);
      if (keyboard) workspace.style.setProperty('--editor-keyboard-height', String(viewport.height) + 'px');
      else workspace.style.removeProperty('--editor-keyboard-height');
    };

    viewport.addEventListener('resize', update);
    update();
    return () => viewport.removeEventListener('resize', update);
  }, []);
  const [dialog, setDialog] = useState<'export' | 'replace' | 'export-before-replace' | null>(null);
  const [workflow, setWorkflow] = useState<Workflow | null>(null);
  const [exportFormat, setExportFormat] = useState<'flattened' | 'source' | 'native'>('flattened');
  const [qualification, setQualification] = useState<{ bytes: Uint8Array; reason: string | null }>();
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const exportJob = useRef<AbortController | null>(null);
  const replacement = useRef<{ name: string; bytes: Uint8Array } | null>(null);
  useEffect(() => () => exportJob.current?.abort(), []);

  // Background render progress: { done, total } while pages stream in, else null
  const [renderProgress, setRenderProgress] = useState<{ done: number; total: number } | null>(null);

  const [renderAttempt, setRenderAttempt] = useState(0);
  const [renderFailed, setRenderFailed] = useState(false);
  const addPage = usePdfStore((s) => s.addPage);
  const pages = usePdfStore((s) => s.pages);
  const fileName = usePdfStore((s) => s.fileName);
  const originalOrder = usePdfStore((s) => s.pages === s.sourcePages);
  const reviewMarks = usePdfStore((s) => Object.values(s.canvasStates).some((json) => json.includes('"editorReview":')));
  const pageCount = usePdfStore((s) => s.pageCount);
  const organizerOpen = useUIStore((s) => s.organizerOpen);
  const readyToExport = pageCount > 0 && pages.length === pageCount;
  const suffix = exportFormat === 'flattened' ? 'flattened' : exportFormat === 'native' ? 'review' : 'marked';
  const exportName = `${fileName?.replace(/\.pdf$/i, '') || 'cosmic-pdf'}-${suffix}.pdf`;
  const canPreserve = originalOrder && qualification?.bytes === pdfBytes && qualification.reason === null;
  const openForExport = dialog === 'export' || dialog === 'export-before-replace';

  useEffect(() => {
    if (!openForExport || !readyToExport || !originalOrder || qualification?.bytes === pdfBytes) return;
    let active = true;
    void import('@/lib/pdf/sourceExport').then(({ loadSourceDocument }) => loadSourceDocument(pdfBytes, pages))
      .then(() => { if (active) setQualification({ bytes: pdfBytes, reason: null }); })
      .catch((error) => {
        if (active) setQualification({ bytes: pdfBytes, reason: error instanceof Error ? error.message : 'Source export is unavailable.' });
      });
    return () => { active = false; };
  }, [openForExport, readyToExport, originalOrder, qualification?.bytes, pdfBytes, pages]);

  const activeTool = useEditorStore((s) => s.activeTool);
  const currentPageIndex = useEditorStore((s) => s.currentPageIndex);
  const hasSelection = useEditorStore((s) => s.selectedIds.length > 0);
  const pendingPlacement = useEditorStore((s) => s.pendingPlacement);

  const [historyRestore, setHistoryRestore] = useState(0);
  const restoreIds = useRef<readonly string[]>([]);

  const propertiesPanelOpen = useUIStore((s) => s.propertiesPanelOpen);
  const viewMode = useUIStore((s) => s.viewMode);
  const activeSheet = useUIStore((s) => s.activeSheet);
  const setActiveSheet = useUIStore((s) => s.setActiveSheet);

  const addToast = useToastStore((s) => s.addToast);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 768px)');
    const wide = window.matchMedia('(min-width: 1200px)');
    const reconcilePanels = () => {
      const ui = useUIStore.getState();
      if (!desktop.matches) {
        useUIStore.setState({
          sidebarOpen: false,
          propertiesPanelOpen: false,
          activeSheet: ui.propertiesPanelOpen ? 'properties' : ui.sidebarOpen ? ui.navigator : ui.activeSheet,
        });
      } else {
        useUIStore.setState({
          activeSheet: null,
          propertiesPanelOpen: ui.propertiesPanelOpen || ui.activeSheet === 'properties',
          sidebarOpen: (!wide.matches && (ui.propertiesPanelOpen || ui.activeSheet === 'properties'))
            ? false : ui.sidebarOpen || ui.activeSheet === 'pages' || ui.activeSheet === 'objects',
          navigator: ui.activeSheet === 'pages' || ui.activeSheet === 'objects' ? ui.activeSheet : ui.navigator,
        });
      }
    };
    desktop.addEventListener('change', reconcilePanels);
    wide.addEventListener('change', reconcilePanels);
    return () => {
      desktop.removeEventListener('change', reconcilePanels);
      wide.removeEventListener('change', reconcilePanels);
    };
  }, []);

  useEffect(() => {
    const startIndex = usePdfStore.getState().sourcePages.length;
    const pageCount = usePdfStore.getState().sourcePageCount;
    if (pageCount > 0 && startIndex === pageCount) return;

    const controller = new AbortController();
    const { signal } = controller;
    const isCurrent = () => !signal.aborted && usePdfStore.getState().sessionId === sessionId;

    const renderPDF = async () => {
      try {
        // The renderer copies this view before PDF.js transfers its buffer.
        await renderPDFProgressive(pdfBytes, {
          startIndex,
          signal,
          onPage: (page, total) => {
            addPage(sessionId, page, total);
            if (!isCurrent()) return;
            setRenderProgress({ done: page.pageIndex + 1, total });

          },
        });
        if (isCurrent()) {
          addToast({ type: 'success', message: `Loaded ${usePdfStore.getState().pageCount} pages` });
        }
      } catch (error) {
        if (!isCurrent()) return;
        console.error('Failed to render PDF:', error);
        setRenderFailed(true);
      } finally {
        if (isCurrent()) setRenderProgress(null);
      }
    };

    void renderPDF();
    return () => controller.abort();
  }, [sessionId, pdfBytes, renderAttempt, addPage, addToast]);

  const applyHistory = useCallback((direction: 'undo' | 'redo') => {
    if (dialog || workflow || usePdfStore.getState().sessionId !== sessionId || useUIStore.getState().organizerBusy) return;
    finishCanvasTextEditing();
    const edit = useHistoryStore.getState()[direction]();
    if (!edit) return;

    const document = usePdfStore.getState();
    const editor = useEditorStore.getState();
    if (edit.kind === 'assembly') {
      restoreIds.current = [];
      document.applyPageRevision(edit[direction === 'undo' ? 'before' : 'after']);
      releaseUnusedPageAssets();
    } else {
      const index = document.pages.findIndex((page) => page.id === edit.pageId);
      if (index < 0) return;
      restoreIds.current = index === editor.currentPageIndex ? editor.selectedIds : [];
      document.updateCanvasState(edit.pageId, direction === 'undo' ? edit.before : edit.after);
      useEditorStore.setState({ currentPageIndex: index, selectedIds: [], selectionBounds: null, selectionBusy: false });
    }
    setHistoryRestore((revision) => revision + 1);
  }, [dialog, workflow, sessionId]);

  const handleUndo = useCallback(() => applyHistory('undo'), [applyHistory]);
  const handleRedo = useCallback(() => applyHistory('redo'), [applyHistory]);

  const replaceDocument = () => {
    if (!replacement.current) return;
    const { name, bytes } = replacement.current;
    replacement.current = null;
    usePdfStore.getState().setFile(name, bytes);
  };

  const requestOpen = (name: string, bytes: Uint8Array) => {
    if (usePdfStore.getState().sessionId !== sessionId || exportJob.current || useUIStore.getState().organizerBusy) return;
    finishCanvasTextEditing();
    replacement.current = { name, bytes };
    if (hasWorkingChanges(usePdfStore.getState())) setDialog('replace');
    else replaceDocument();
  };

  const requestExport = useCallback(() => {
    if (exportJob.current || dialog || workflow || useUIStore.getState().organizerBusy) return;
    finishCanvasTextEditing();
    setExportError(false);
    setExportFormat('flattened');
    setDialog('export');
  }, [dialog, workflow]);

  const closeDialog = () => {
    exportJob.current?.abort();
    replacement.current = null;
    setDialog(null);
  };

  const handleExport = async () => {
    if (exportJob.current || !readyToExport || (exportFormat !== 'flattened' && !canPreserve)) return;
    finishCanvasTextEditing();
    const revision = usePdfStore.getState();
    if (revision.sessionId !== sessionId) return;
    const controller = new AbortController();
    exportJob.current = controller;
    setExportError(false);
    setIsExporting(true);
    try {
      let output: Uint8Array;
      if (exportFormat === 'flattened') {
        const { exportFlattenedPDF } = await import('@/lib/pdf/exporter');
        output = await exportFlattenedPDF(revision.pages, revision.canvasStates, revision.pageCount, controller.signal);
      } else {
        if (!revision.pdfBytes || revision.pages !== revision.sourcePages) throw new Error('The original page sequence is required.');
        const { exportSourcePDF } = await import('@/lib/pdf/sourceExport');
        output = await exportSourcePDF(revision.pdfBytes, revision.pages, revision.canvasStates, controller.signal,
          { native: exportFormat === 'native' });
      }
      if (controller.signal.aborted || usePdfStore.getState().sessionId !== sessionId) return;
      downloadPDF(output, exportName);
      addToast({ type: 'success', message: 'Download started.' });
      if (dialog === 'export-before-replace') replaceDocument();
      else setDialog(null);
    } catch (error) {
      if (controller.signal.aborted || usePdfStore.getState().sessionId !== sessionId) return;
      console.error('Export failed:', error);
      setExportError(true);
    } finally {
      exportJob.current = null;
      if (usePdfStore.getState().sessionId === sessionId) setIsExporting(false);
    }
  };

  const openWorkflow = useCallback((next: Workflow) => {
    if (dialog || workflow || useUIStore.getState().organizerOpen) return;
    finishCanvasTextEditing();
    setWorkflow(next);
  }, [dialog, workflow]);

  useEffect(() => {
    const find = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'f') return;
      if (dialog || workflow || useUIStore.getState().organizerOpen) return;
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable], [role=dialog]')) return;
      event.preventDefault();
      openWorkflow('find');
    };
    window.addEventListener('keydown', find);
    return () => window.removeEventListener('keydown', find);
  }, [dialog, workflow, openWorkflow]);

  const preparePlacement = (kind: 'Image' | 'Signature', dataUrl: string, opacity = 1) => {
    if (usePdfStore.getState().sessionId !== sessionId) return;
    useEditorStore.setState({ activeTool: 'select', pendingPlacement: { kind, dataUrl, opacity } });
    useUIStore.setState({ propertiesPanelOpen: false, activeSheet: null });
    if (window.innerWidth >= 768) document.getElementById('editor-document')?.focus({ preventScroll: true });
  };

  // Keyboard shortcut: Ctrl+Z, Ctrl+Y
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.altKey || !(e.ctrlKey || e.metaKey) ||
          (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable], [role=dialog]'))) return;
      const key = e.key.toLowerCase();
      if (key === 'z' || key === 'y') {
        e.preventDefault();
        if (key === 'y' || e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo]);

  const panel = hasSelection && activeTool === 'select' ? 'selection' : tools[activeTool].panel;
  const panelTitle = panel === 'selection' ? 'Selection properties' : panel === 'defaults' ? 'Tool options' : tools[activeTool].label;
  const closeToolPanel = () => {
    useUIStore.setState({ propertiesPanelOpen: false });
    document.querySelector<HTMLElement>('[data-selection-properties], [data-tool-options]')?.focus();
  };
  const renderPanel = (compact: boolean) => {
    if (panel === 'selection') return <ObjectInspector />;
    if (panel === 'signature') {
      const initialTab = activeTool === 'signature-type' ? 'type' : activeTool === 'signature-upload' ? 'upload' : 'draw';
      return <SignaturePad key={initialTab} initialTab={initialTab} onPlace={(dataUrl) => preparePlacement('Signature', dataUrl)} />;
    }
    if (panel === 'image') return <ImageStamp onPlace={(dataUrl, opacity) => preparePlacement('Image', dataUrl, opacity)} />;
    return <PropertiesPanel compact={compact} />;
  };

  return (
    <div ref={workspaceRef} className="editor-workspace flex flex-col overflow-hidden" style={{ height: 'var(--editor-keyboard-height, 100dvh)' }}>
      <ToastContainer />

      <Toolbar onExport={requestExport} onOpen={requestOpen} onUndo={handleUndo} onRedo={handleRedo} onWorkflow={openWorkflow} />
      {!organizerOpen && <TaskToolbar onWorkflow={openWorkflow} />}
      {workflow && <DocumentWorkflow workflow={workflow} onClose={() => {
        if (workflow === 'decorate') setHistoryRestore((revision) => revision + 1);
        setWorkflow(null);
      }} />}

      <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open) closeDialog(); }}>
        <DialogContent>
          {dialog === 'replace' ? (
            <>
              <DialogTitle>Open another PDF?</DialogTitle>
              <DialogDescription>There are changes in this tab. Download a copy before opening the next file, or discard the changes.</DialogDescription>
              {!readyToExport && <p role="status">Keep editing to finish preparing the PDF for download.</p>}
              <DialogFooter>
                <Button variant="outline" onClick={closeDialog}>Keep editing</Button>
                <Button variant="outline" onClick={replaceDocument}>Discard and open</Button>
                <Button disabled={!readyToExport} onClick={() => { setExportFormat('flattened'); setExportError(false); setDialog('export-before-replace'); }}>Export copy</Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogTitle>{exportFormat === 'flattened' ? 'Flatten to page images' : exportFormat === 'native' ? 'Native review annotations' : 'Preserve source pages'}</DialogTitle>
              <DialogDescription>
                {exportName}. {pageCount > 0 ? `${pageCount} ${pageCount === 1 ? 'page' : 'pages'}. ` : ''}
                {exportFormat === 'flattened'
                  ? 'The copy shows your visible marks. Text selection, links, fillable fields and editable annotations are lost.'
                  : exportFormat === 'native'
                    ? 'Source text stays searchable. Review notes, text highlights and underlines are PDF annotations. Other marks are visual overlays. Covered source content remains in the file.'
                    : 'Source text stays searchable. Added marks are visual overlays. Covered source content remains in the file.'}
              </DialogDescription>
              {canPreserve && (
                <label className="grid gap-1 text-sm">Output format
                  <select disabled={isExporting} value={exportFormat} className="rounded border p-2 text-base"
                    onChange={(event) => {
                      const format = event.currentTarget.value;
                      if (format === 'flattened' || format === 'source' || format === 'native') setExportFormat(format);
                      setExportError(false);
                    }}>
                    <option value="flattened">Flattened PDF</option>
                    <option value="source">Source PDF with visual overlays</option>
                    {reviewMarks && <option value="native">Source PDF with native review annotations</option>}
                  </select>
                </label>
              )}
              {readyToExport && !canPreserve && (
                <p className="text-xs text-[var(--editor-muted)]">{!originalOrder
                  ? 'Page assembly changes require a flattened copy.'
                  : qualification?.reason || 'Checking source export compatibility…'}</p>
              )}
              {!readyToExport && <p role="status">{renderFailed
                ? 'Close Export and retry rendering before downloading.'
                : 'Download becomes available when all pages are ready.'}</p>}
              {isExporting && <p role="status">Preparing the PDF…</p>}
              {exportError && <p role="alert">Couldn’t export the PDF. Your edits are still in this tab. Try again.</p>}
              <DialogFooter>
                <Button variant="outline" onClick={closeDialog}>Cancel</Button>
                <Button disabled={!readyToExport || isExporting || (exportFormat !== 'flattened' && !canPreserve)} onClick={handleExport}>
                  {exportError ? 'Retry download' : exportFormat === 'flattened' ? 'Download flattened copy' : 'Download source copy'}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {renderFailed && (
        <div role="alert" className="flex items-center justify-between gap-3 px-4 py-2 text-sm bg-amber-50">
          <span>Couldn’t prepare the full PDF. Retry or open another file.</span>
          <Button variant="outline" size="sm" onClick={() => {
            setRenderFailed(false);
            setRenderAttempt((attempt) => attempt + 1);
          }}>Retry rendering</Button>
        </div>
      )}

      {/* Background page-render progress (non-blocking; editor is already usable) */}
      {renderProgress && renderProgress.done < renderProgress.total && (
        <div className="fixed bottom-4 right-4 z-40 flex items-center gap-3 rounded-lg bg-[#0F172A] px-4 py-2.5 text-white shadow-xl">
          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
          <span className="text-sm font-medium">
            Rendering pages… {renderProgress.done}/{renderProgress.total}
          </span>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <Sidebar />

        <main id="editor-document" aria-label="PDF document" tabIndex={-1} className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className={`min-h-0 flex-1 flex-col overflow-hidden ${viewMode === 'scroll' || organizerOpen ? 'hidden' : 'flex'}`}>
            <CanvasEditor key={`${pages[currentPageIndex]?.id}:${pages[currentPageIndex]?.imageDataUrl}:${currentPageIndex}:${historyRestore}`} canvasRef={canvasRef} restoreIds={restoreIds} />
          </div>
          {viewMode === 'scroll' && !organizerOpen && <ScrollView />}
          {organizerOpen && <PageOrganizer onDone={(pageId) => {
            const index = pages.findIndex((page) => page.id === pageId);
            if (index >= 0) useEditorStore.getState().setCurrentPage(index);
            useUIStore.setState({ organizerOpen: false, ...(index >= 0 && { viewMode: 'edit' }) });
            document.getElementById('editor-document')?.focus({ preventScroll: true });
          }} />}
          {!organizerOpen && pendingPlacement && viewMode === 'edit' && (
            <div role="status" className="absolute left-1/2 top-2 z-30 flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-2 rounded-md border border-[var(--editor-divider)] bg-white px-2 py-1 text-sm shadow-sm">
              <span>Place {pendingPlacement.kind.toLowerCase()} on the page</span>
              <Button variant="ghost" size="sm" onClick={() => useEditorStore.setState({ pendingPlacement: null })}>Cancel</Button>
            </div>
          )}
          {!organizerOpen && <SelectionContextBar variant="desktop" />}
        </main>

        {!organizerOpen && propertiesPanelOpen && panel && viewMode === 'edit' && (
          <aside aria-label={panelTitle} onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            closeToolPanel();
          }} className="absolute inset-y-0 right-0 z-20 hidden w-[272px] max-w-full shrink-0 flex-col border-l border-[var(--editor-divider)] bg-white md:flex min-[880px]:static min-[1200px]:w-72">
            <div className="flex h-10 shrink-0 items-center justify-end px-2">
              <Button variant="ghost" aria-label="Close tool options" className="workspace-icon"
                onClick={closeToolPanel}><X aria-hidden="true" /></Button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">{renderPanel(false)}</div>
          </aside>
        )}
      </div>

      {!organizerOpen && <>
        <ViewControls />
        <SelectionContextBar variant="phone" />
        <BottomToolbar onWorkflow={openWorkflow} />
      </>}

      <Sheet open={!organizerOpen && activeSheet === 'properties' && viewMode === 'edit' && !!panel}
        onOpenChange={(open) => { if (!open && useUIStore.getState().activeSheet === 'properties') setActiveSheet(null); }}>
        <SheetContent side="bottom" finalFocus={() => {
          if (useEditorStore.getState().pendingPlacement) return document.getElementById('editor-document');
          return document.querySelector<HTMLElement>('[data-phone-properties]') ?? document.getElementById('editor-document');
        }} className="workspace-surface md:hidden max-h-[70dvh] overflow-auto rounded-t-xl border-none bg-white pb-[env(safe-area-inset-bottom)]">
          <SheetTitle className="sr-only">{panelTitle}</SheetTitle>
          {panel && renderPanel(true)}
        </SheetContent>
      </Sheet>
    </div>
  );
}

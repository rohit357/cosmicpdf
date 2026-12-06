'use client';

import { useEffect, useRef, useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { usePdfStore } from '@/store/pdfStore';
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
import { commitCanvasEdit, finishCanvasTextEditing } from '@/lib/canvas/canvasRegistry';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { SIGNATURE_TOOLS, IMAGE_TOOLS, hasPropertiesContent } from '@/lib/editor/toolPanels';

// Dynamically import heavy UI components
const Sidebar = dynamic(() => import('@/components/editor/Sidebar'), { ssr: false });
const Toolbar = dynamic(() => import('@/components/editor/Toolbar'), { ssr: false });
const CanvasEditor = dynamic(() => import('@/components/editor/Canvas'), { ssr: false });
const PageStrip = dynamic(() => import('@/components/editor/PageStrip'), { ssr: false });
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
  const [dialog, setDialog] = useState<'export' | 'replace' | 'export-before-replace' | null>(null);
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
  const pageCount = usePdfStore((s) => s.pageCount);
  const readyToExport = pageCount > 0 && pages.length === pageCount;
  const exportName = `${fileName?.replace(/\.pdf$/i, '') || 'cosmic-pdf'}-flattened.pdf`;

  const activeTool = useEditorStore((s) => s.activeTool);
  const currentPageIndex = useEditorStore((s) => s.currentPageIndex);

  const [historyRestore, setHistoryRestore] = useState(0);

  const propertiesPanelOpen = useUIStore((s) => s.propertiesPanelOpen);
  const setSidebarOpen = useUIStore((s) => s.setSidebarOpen);
  const viewMode = useUIStore((s) => s.viewMode);
  const activeSheet = useUIStore((s) => s.activeSheet);
  const setActiveSheet = useUIStore((s) => s.setActiveSheet);

  const addToast = useToastStore((s) => s.addToast);

  // Auto-close sidebar on mobile
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 768) {
        setSidebarOpen(false);
      }
    };
    handleResize(); // Check on mount
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [setSidebarOpen]);

  useEffect(() => {
    const startIndex = usePdfStore.getState().pages.length;
    const pageCount = usePdfStore.getState().pageCount;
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

            if (page.pageIndex === 0) {
              const isMobile = window.innerWidth < 768;
              const sidebarW = isMobile ? 0 : 220;
              const propsW = useUIStore.getState().propertiesPanelOpen ? 250 : 0;
              const padding = isMobile ? 16 : 64;
              const fitZoom = (window.innerWidth - sidebarW - propsW - padding) / page.width;
              useEditorStore.getState().setZoom(Math.max(0.3, Math.min(1, fitZoom)));
            }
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
    if (dialog || usePdfStore.getState().sessionId !== sessionId) return;
    finishCanvasTextEditing();
    const edit = useHistoryStore.getState()[direction]();
    if (!edit) return;

    usePdfStore.getState().updateCanvasState(edit.pageIndex, direction === 'undo' ? edit.before : edit.after);
    useEditorStore.setState({ currentPageIndex: edit.pageIndex, selectedElementId: null });
    setHistoryRestore((revision) => revision + 1);
  }, [dialog, sessionId]);

  const handleUndo = useCallback(() => applyHistory('undo'), [applyHistory]);
  const handleRedo = useCallback(() => applyHistory('redo'), [applyHistory]);

  const replaceDocument = () => {
    if (!replacement.current) return;
    const { name, bytes } = replacement.current;
    replacement.current = null;
    usePdfStore.getState().setFile(name, bytes);
  };

  const requestOpen = (name: string, bytes: Uint8Array) => {
    if (usePdfStore.getState().sessionId !== sessionId || exportJob.current) return;
    finishCanvasTextEditing();
    replacement.current = { name, bytes };
    if (Object.keys(usePdfStore.getState().canvasStates).length > 0) setDialog('replace');
    else replaceDocument();
  };

  const requestExport = useCallback(() => {
    if (exportJob.current || dialog) return;
    finishCanvasTextEditing();
    setExportError(false);
    setDialog('export');
  }, [dialog]);

  const closeDialog = () => {
    exportJob.current?.abort();
    replacement.current = null;
    setDialog(null);
  };

  const handleExport = async () => {
    if (exportJob.current || !readyToExport) return;
    finishCanvasTextEditing();
    const revision = usePdfStore.getState();
    if (revision.sessionId !== sessionId) return;
    const controller = new AbortController();
    exportJob.current = controller;
    setExportError(false);
    setIsExporting(true);
    try {
      const { exportFlattenedPDF } = await import('@/lib/pdf/exporter');
      const output = await exportFlattenedPDF(revision.pages, revision.canvasStates, revision.pageCount, controller.signal);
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

  // Handle signature placement
  const handleSignaturePlace = useCallback(
    async (dataUrl: string) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const center = canvas.getVpCenter();
      
      const { createImageElement } = await import('@/lib/canvas/elements');
      const imgElement = await createImageElement(dataUrl, center.x, center.y, 200);
      if (canvasRef.current !== canvas || usePdfStore.getState().sessionId !== sessionId ||
          useEditorStore.getState().currentPageIndex !== currentPageIndex) return;
      
      // Fabric expects originX and originY to be center for correct placement if we pass center coordinates
      imgElement.set({ originX: 'center', originY: 'center' });
      
      canvas.add(imgElement);
      canvas.setActiveObject(imgElement);
      canvas.renderAll();

      commitCanvasEdit(canvas, sessionId, currentPageIndex);
      addToast({ type: 'success', message: 'Signature placed!' });
    },
    [currentPageIndex, sessionId, addToast]
  );

  // Handle image stamp placement
  const handleImagePlace = useCallback(
    async (dataUrl: string) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const center = canvas.getVpCenter();

      const { createImageElement } = await import('@/lib/canvas/elements');
      const imgElement = await createImageElement(dataUrl, center.x, center.y, 300);
      if (canvasRef.current !== canvas || usePdfStore.getState().sessionId !== sessionId ||
          useEditorStore.getState().currentPageIndex !== currentPageIndex) return;
      
      imgElement.set({ originX: 'center', originY: 'center' });

      canvas.add(imgElement);
      canvas.setActiveObject(imgElement);
      canvas.renderAll();

      commitCanvasEdit(canvas, sessionId, currentPageIndex);
      addToast({ type: 'success', message: 'Image placed!' });
    },
    [currentPageIndex, sessionId, addToast]
  );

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

  const showSignaturePanel = SIGNATURE_TOOLS.includes(activeTool);
  const showImagePanel = IMAGE_TOOLS.includes(activeTool);
  const showRightPanel = propertiesPanelOpen;

  return (
    <div className="h-dvh flex flex-col overflow-hidden">
      <ToastContainer />

      <Toolbar onExport={requestExport} onOpen={requestOpen} onUndo={handleUndo} onRedo={handleRedo} />

      <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open) closeDialog(); }}>
        <DialogContent>
          {dialog === 'replace' ? (
            <>
              <DialogTitle>Open another PDF?</DialogTitle>
              <DialogDescription>There are marks in this tab. Download a copy before opening the next file, or discard the marks.</DialogDescription>
              {!readyToExport && <p role="status">Keep editing to finish preparing the PDF for download.</p>}
              <DialogFooter>
                <Button variant="outline" onClick={closeDialog}>Keep editing</Button>
                <Button variant="outline" onClick={replaceDocument}>Discard and open</Button>
                <Button disabled={!readyToExport} onClick={() => setDialog('export-before-replace')}>Export copy</Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogTitle>Flatten to page images</DialogTitle>
              <DialogDescription>
                {exportName}. {pageCount > 0 ? `${pageCount} ${pageCount === 1 ? 'page' : 'pages'}. ` : ''}
                The copy shows your visible marks. Text selection, links, fillable fields and editable annotations are lost.
              </DialogDescription>
              {!readyToExport && <p role="status">{renderFailed
                ? 'Close Export and retry rendering before downloading.'
                : 'Download becomes available when all pages are ready.'}</p>}
              {isExporting && <p role="status">Preparing the PDF…</p>}
              {exportError && <p role="alert">Couldn’t export the PDF. Your edits are still in this tab. Try again.</p>}
              <DialogFooter>
                <Button variant="outline" onClick={closeDialog}>Cancel</Button>
                <Button disabled={!readyToExport || isExporting} onClick={handleExport}>
                  {exportError ? 'Retry download' : 'Download flattened copy'}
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

      {/* Main Content */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Sidebar */}
        <Sidebar />

        {/* Center: edit canvas (kept mounted to preserve fabric state) and,
            in scroll mode, a read-only continuous page preview on top. */}
        <div className="flex-1 flex flex-col overflow-hidden min-w-0 relative">
          <div className={`flex-1 flex flex-col overflow-hidden min-w-0 ${viewMode === 'scroll' ? 'hidden' : ''}`}>
            <CanvasEditor key={`${currentPageIndex}:${historyRestore}`} canvasRef={canvasRef} />
            <PageStrip />
          </div>
          {viewMode === 'scroll' && <ScrollView />}
          {/* Phone-only chrome: selection actions above the bottom navigation */}
          <SelectionContextBar />
          <BottomToolbar onUndo={handleUndo} onRedo={handleRedo} />
        </div>

        {/* Right Panel — hidden on mobile unless propertiesPanelOpen.
            Not shown in scroll mode (read-only preview has no properties).
            On phones the signature/image overlay stops above the bottom
            navigation, otherwise it covered the tool slots and the only way
            out of the tool was the leftmost buttons. */}
        {showRightPanel && viewMode === 'edit' && (
          <>
            {showSignaturePanel ? (
              <div className="
                fixed md:relative z-30 md:z-auto
                right-0 top-12 md:top-auto
                bottom-[calc(3.5rem+env(safe-area-inset-bottom))] md:bottom-0
                w-[280px] bg-[#1E293B] border-l border-white/5 overflow-y-auto shrink-0
              ">
                <SignaturePad onPlace={handleSignaturePlace} />
              </div>
            ) : showImagePanel ? (
              <div className="
                fixed md:relative z-30 md:z-auto
                right-0 top-12 md:top-auto
                bottom-[calc(3.5rem+env(safe-area-inset-bottom))] md:bottom-0
                w-[280px] bg-[#1E293B] border-l border-white/5 overflow-y-auto shrink-0
              ">
                <ImageStamp onPlace={handleImagePlace} />
              </div>
            ) : (
              <div className="
                hidden md:block
                w-[280px] shrink-0
              ">
                <PropertiesPanel />
              </div>
            )}
          </>
        )}
      </div>

      {/* Phone-only properties/file-tools bottom sheet. Desktop keeps the
          fixed right panel above; PropertiesPanel content is shared. */}
      <Sheet
        open={activeSheet === 'properties' && viewMode === 'edit' && hasPropertiesContent(activeTool)}
        onOpenChange={(open) => setActiveSheet(open ? 'properties' : null)}
      >
        <SheetContent
          side="bottom"
          className="md:hidden rounded-t-2xl border-none bg-[#1E293B] p-0 pb-[env(safe-area-inset-bottom)] max-h-[70dvh] overflow-y-auto"
        >
          {/* Title required by base-ui dialog a11y; visually the panel has its own heading */}
          <SheetTitle className="sr-only">Tool properties</SheetTitle>
          <PropertiesPanel variant="sheet" />
        </SheetContent>
      </Sheet>
    </div>
  );
}

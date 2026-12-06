'use client';

import { useRef, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { Workflow } from './DocumentWorkflow';
import { ArrowLeft, ChevronDown, Download, Redo2, Undo2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useEditorStore } from '@/store/editorStore';
import { pasteCanvasObjects } from '@/lib/editor/clipboard';
import { hasWorkingChanges, usePdfStore } from '@/store/pdfStore';
import { useUIStore } from '@/store/uiStore';
import { useHistoryStore } from '@/store/historyStore';
import { useToastStore } from '@/components/ui/ToastProvider';
import { commitCanvasEdit, finishCanvasTextEditing, getActiveCanvas } from '@/lib/canvas/canvasRegistry';
import { clearCanvasObjects } from '@/lib/canvas/fabricManager';
import { fileTools, selectTool, tools } from '@/lib/editor/toolPanels';

const MAX_FILE_SIZE = 100 * 1024 * 1024;

interface ToolbarProps {
  onExport: () => void;
  onOpen: (name: string, bytes: Uint8Array) => void;
  onUndo: () => void;
  onRedo: () => void;
  onWorkflow: (workflow: Workflow) => void;
}

export default function Toolbar({ onExport, onOpen, onUndo, onRedo, onWorkflow }: ToolbarProps) {
  const fileName = usePdfStore((s) => s.fileName);
  const hasMarks = usePdfStore((s) => Object.keys(s.canvasStates).length > 0);
  const dirty = usePdfStore(hasWorkingChanges);
  const organizing = useUIStore((s) => s.organizerOpen);
  const busy = useUIStore((s) => s.organizerBusy);
  const canUndo = useHistoryStore((s) => s.undoStack.length > 0);
  const canRedo = useHistoryStore((s) => s.redoStack.length > 0);
  const addToast = useToastStore((s) => s.addToast);
  const openRequest = useRef(0);
  const fileMenu = useRef<HTMLButtonElement>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const hasCopiedObjects = useEditorStore((state) => state.objectClipboard !== null);
  const canvasReady = useEditorStore((state) => state.canvasPageId !== null);
  const editing = useUIStore((state) => state.viewMode === 'edit');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    const request = ++openRequest.current;
    if (file.type !== 'application/pdf') {
      addToast({ type: 'error', message: 'Please upload a PDF file.' });
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      addToast({ type: 'error', message: 'File too large. Maximum size is 100MB.' });
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (request === openRequest.current) onOpen(file.name, bytes);
    } catch {
      if (request === openRequest.current) addToast({ type: 'error', message: 'Couldn’t read this PDF.' });
    }
  }, [onOpen, addToast]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!event.defaultPrevented && !event.isComposing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        onExport();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onExport]);

  const clearMarks = () => {
    const canvas = getActiveCanvas();
    if (!canvas) return;
    finishCanvasTextEditing();
    const { sessionId } = usePdfStore.getState();
    const { currentPageIndex } = useEditorStore.getState();
    clearCanvasObjects(canvas);
    commitCanvasEdit(canvas, sessionId, currentPageIndex);
    addToast({ type: 'info', message: `Cleared marks on page ${currentPageIndex + 1}.` });
  };

  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-[var(--editor-divider)] bg-white px-2 md:h-[52px] md:gap-2 md:px-3">
      <Link href="#editor-document" className="sr-only focus:not-sr-only">Skip to document</Link>
      <Link href="/" onClick={finishCanvasTextEditing} aria-label="Back to home" title="Back to home"
        className="workspace-icon hidden sm:inline-flex">
        <ArrowLeft aria-hidden="true" />
      </Link>
      <input ref={fileInputRef} type="file" accept="application/pdf" onChange={handleFileUpload} className="hidden" />
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button ref={fileMenu} variant="ghost" className="workspace-tool" />}>
          File<ChevronDown aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="min-w-56">
          <DropdownMenuItem disabled={busy} onClick={() => fileInputRef.current?.click()}><Upload />Open PDF</DropdownMenuItem>
          <DropdownMenuItem className="sm:hidden" render={<Link href="/" onClick={finishCanvasTextEditing} />}>Back to home</DropdownMenuItem>
          <DropdownMenuItem className="md:hidden" disabled={!canUndo || busy} onClick={onUndo}>Undo</DropdownMenuItem>
          <DropdownMenuItem className="md:hidden" disabled={!canRedo || busy} onClick={onRedo}>Redo</DropdownMenuItem>
          <DropdownMenuItem disabled={!hasMarks || organizing} onClick={clearMarks}>Clear marks on this page</DropdownMenuItem>
          {hasCopiedObjects && ([false, true] as const).map((inPlace) => <DropdownMenuItem key={String(inPlace)}
            disabled={!canvasReady || !editing || organizing || busy} onClick={() => {
              void pasteCanvasObjects(inPlace).catch(() => addToast({ type: 'error', message: 'Could not paste these objects.' }));
            }}>{inPlace ? 'Paste objects in place' : 'Paste objects'}</DropdownMenuItem>)}
          <DropdownMenuItem disabled={organizing} onClick={() => onWorkflow('find')}>Find in PDF</DropdownMenuItem>
          <DropdownMenuItem disabled={organizing} onClick={() => onWorkflow('review')}>Review notes</DropdownMenuItem>
          <DropdownMenuItem disabled={organizing} onClick={() => onWorkflow('form')}>Fill form</DropdownMenuItem>
          <DropdownMenuItem disabled={organizing} onClick={() => onWorkflow('decorate')}>Headers, footers and watermark</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setShortcutsOpen(true)}>Keyboard shortcuts</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>File utilities</DropdownMenuLabel>
            {fileTools.map((tool) => {
              const { label, icon: Icon } = tools[tool];
              return <DropdownMenuItem key={tool} disabled={organizing} onClick={() => selectTool(tool)}><Icon />{label}</DropdownMenuItem>;
            })}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <div className="min-w-0 flex-1 px-1">
        <h1 title={fileName ?? undefined} className="truncate text-sm font-semibold md:text-base">{fileName}</h1>
        {dirty && <span className="block truncate text-xs leading-4 text-[var(--editor-muted)]">Changes in this tab</span>}
      </div>
      <div className="hidden items-center gap-1 md:flex">
        <Button variant="ghost" className="workspace-icon" disabled={!canUndo || busy} onClick={onUndo} aria-label="Undo" title="Undo (Ctrl/⌘+Z)"><Undo2 /></Button>
        <Button variant="ghost" className="workspace-icon" disabled={!canRedo || busy} onClick={onRedo} aria-label="Redo" title="Redo (Ctrl/⌘+Shift+Z)"><Redo2 /></Button>
      </div>
      <Button className="workspace-export" disabled={busy} onClick={onExport} aria-label="Export PDF" title="Export PDF (Ctrl/⌘+S)">
        <Download aria-hidden="true" />Export
      </Button>
      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent finalFocus={fileMenu}>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <dl className="grid grid-cols-2 gap-2">
            <dt>Undo</dt><dd><kbd>Ctrl/⌘+Z</kbd></dd>
            <dt>Redo</dt><dd><kbd>Ctrl/⌘+Shift+Z</kbd></dd>
            <dt>Export PDF</dt><dd><kbd>Ctrl/⌘+S</kbd></dd>
            <dt>Delete object</dt><dd><kbd>Delete</kbd></dd>
            <dt>Copy, cut, paste</dt><dd><kbd>Ctrl/⌘+C, X, V</kbd></dd>
            <dt>Nudge object 1 pt</dt><dd><kbd>Arrow keys</kbd></dd>
            <dt>Nudge object 10 pt</dt><dd><kbd>Shift+Arrow keys</kbd></dd>
            <dt>Format highlighted characters</dt><dd><kbd>Ctrl/⌘+B, I, U</kbd></dd>
            <dt>Finish typing</dt><dd><kbd>Ctrl/⌘+Enter</kbd></dd>
            <dt>Constrain shape or angle</dt><dd><kbd>Shift+drag</kbd></dd>
          </dl>
        </DialogContent>
      </Dialog>
    </header>
  );
}

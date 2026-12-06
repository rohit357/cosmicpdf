'use client';

import { useRef } from 'react';
import { Columns2, Ellipsis, Layers, PenLine, SlidersHorizontal } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import PageStrip from './PageStrip';
import ObjectsNavigator from './ObjectsNavigator';
import { useEditorStore } from '@/store/editorStore';
import { useUIStore } from '@/store/uiStore';
import { insertTools, markupTools, openToolPanel, selectTool, tools } from '@/lib/editor/toolPanels';
import type { ActiveTool } from '@/types';
import type { Workflow } from './DocumentWorkflow';

export default function BottomToolbar({ onWorkflow }: { onWorkflow: (workflow: Workflow) => void }) {
  const activeTool = useEditorStore((state) => state.activeTool);
  const selected = useEditorStore((state) => state.selectedIds.length);
  const viewMode = useUIStore((state) => state.viewMode);
  const sheet = useUIStore((state) => state.activeSheet);
  const setSheet = useUIStore((state) => state.setActiveSheet);
  const trigger = useRef<HTMLButtonElement>(null);
  const activeSheet = sheet === 'draw' || sheet === 'pages' || sheet === 'objects' || sheet === 'more' ? sheet : null;

  const toolButton = (id: ActiveTool) => {
    const { label, icon: Icon } = tools[id];
    return (
      <button key={id} type="button" aria-pressed={activeTool === id} onClick={() => selectTool(id)}
        className="workspace-tool flex min-h-11 items-center gap-2 rounded px-3 text-left">
        <Icon aria-hidden="true" />{label}
      </button>
    );
  };

  const open = (next: 'draw' | 'pages' | 'more', button: HTMLButtonElement) => {
    trigger.current = button;
    setSheet(next);
  };

  return (
    <>
      {(!selected || viewMode === 'scroll') && (
        <nav aria-label="Editor tools" className="workspace-mobile-bar grid shrink-0 grid-cols-5 border-t border-[var(--editor-divider)] bg-white md:hidden">
          {(['select', 'text'] as const).map((id) => {
            const { label, icon: Icon } = tools[id];
            return (
              <button key={id} type="button" className="workspace-slot" aria-pressed={viewMode === 'edit' && activeTool === id}
                onClick={() => selectTool(id)}><Icon aria-hidden="true" />{label}</button>
            );
          })}
          <button type="button" className="workspace-slot" aria-expanded={sheet === 'draw'}
            onClick={(event) => open('draw', event.currentTarget)}><PenLine aria-hidden="true" />Mark up</button>
          <button type="button" className="workspace-slot" aria-expanded={sheet === 'pages'}
            onClick={(event) => open('pages', event.currentTarget)}><Columns2 aria-hidden="true" />Pages</button>
          <button type="button" className="workspace-slot" aria-expanded={sheet === 'more'}
            onClick={(event) => open('more', event.currentTarget)}><Ellipsis aria-hidden="true" />More</button>
        </nav>
      )}

      <Sheet open={activeSheet !== null} onOpenChange={(shown) => {
        if (!shown && activeSheet && useUIStore.getState().activeSheet === activeSheet) setSheet(null);
      }}>
        <SheetContent side="bottom" finalFocus={trigger} className="workspace-surface md:hidden max-h-[70dvh] overflow-auto rounded-t-xl bg-white pb-[env(safe-area-inset-bottom)]">
          <SheetHeader>
            <SheetTitle>{activeSheet === 'pages' ? 'Pages' : activeSheet === 'objects' ? 'Objects' : activeSheet === 'draw' ? 'Mark up' : 'More tools'}</SheetTitle>
          </SheetHeader>
          {activeSheet === 'pages' && <PageStrip onNavigate={() => setSheet(null)} />}
          {activeSheet === 'objects' && <ObjectsNavigator onNavigate={() => setSheet(null)} />}
          {activeSheet === 'draw' && <div className="grid grid-cols-2 gap-1 px-3 pb-3">
            {(['find', 'review'] as const).map((workflow) => <button key={workflow} type="button"
              className="workspace-tool min-h-11 rounded px-3 text-left" onClick={() => {
                selectTool('select');
                onWorkflow(workflow);
              }}>{workflow === 'find' ? 'Find and mark text' : 'Review notes'}</button>)}
            {markupTools.map(toolButton)}
          </div>}
          {activeSheet === 'more' && (
            <div className="grid grid-cols-2 gap-1 px-3 pb-3">
              {toolButton('pan')}
              <button type="button" className="workspace-tool flex min-h-11 items-center gap-2 rounded px-3" onClick={() => setSheet('objects')}>
                <Layers aria-hidden="true" />Objects
              </button>
              {viewMode === 'edit' && tools[activeTool].panel && (
                <button type="button" className="workspace-tool flex min-h-11 items-center gap-2 rounded px-3" onClick={openToolPanel}>
                  <SlidersHorizontal aria-hidden="true" />Tool options
                </button>
              )}
              {insertTools.filter((id) => id !== 'text').map(toolButton)}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

'use client';

import { PanelRight, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useEditorStore } from '@/store/editorStore';
import { useUIStore } from '@/store/uiStore';
import { insertTools, markupTools, openToolPanel, selectTool, tools } from '@/lib/editor/toolPanels';
import type { ActiveTool } from '@/types';
import type { Workflow } from './DocumentWorkflow';

function ToolButton({ tool, className }: { tool: ActiveTool; className?: string }) {
  const activeTool = useEditorStore((state) => state.activeTool);
  const { label, icon: Icon } = tools[tool];
  return (
    <Button variant="ghost" aria-pressed={activeTool === tool} onClick={() => selectTool(tool)}
      className={`workspace-tool ${className ?? ''}`}>
      <Icon aria-hidden="true" /> {label}
    </Button>
  );
}

function ToolMenu({ label, items, onReview }: { label: string; items: ActiveTool[]; onReview?: (workflow: Workflow) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" className="workspace-tool" />}>
        {label}<ChevronDown aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-44">
        {onReview && <>
          <DropdownMenuItem onClick={() => { selectTool('select'); onReview('find'); }}>Find and mark text</DropdownMenuItem>
          <DropdownMenuItem onClick={() => { selectTool('select'); onReview('review'); }}>Review notes</DropdownMenuItem>
        </>}
        {items.map((item) => {
          const { label, icon: Icon } = tools[item];
          return <DropdownMenuItem key={item} onClick={() => selectTool(item)}><Icon />{label}</DropdownMenuItem>;
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function TaskToolbar({ onWorkflow }: { onWorkflow: (workflow: Workflow) => void }) {
  const tool = useEditorStore((state) => state.activeTool);
  const panelOpen = useUIStore((state) => state.propertiesPanelOpen);
  const viewMode = useUIStore((state) => state.viewMode);

  return (
    <nav aria-label="Editing tools" onKeyDown={(event) => {
      if (!(event.target instanceof HTMLElement) || !event.currentTarget.contains(event.target)) return;
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      const buttons = [...event.currentTarget.querySelectorAll('button:not(:disabled)')]
        .filter((button) => button instanceof HTMLElement && button.getClientRects().length) as HTMLButtonElement[];
      const current = buttons.indexOf(event.target as HTMLButtonElement);
      if (current === -1) return;
      event.preventDefault();
      const delta = event.key === 'ArrowLeft' ? -1 : 1;
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
        : (current + delta + buttons.length) % buttons.length;
      buttons[next]?.focus();
    }} className="hidden h-12 shrink-0 items-center gap-1 border-b border-[var(--editor-divider)] bg-white px-3 min-[1200px]:h-11 md:flex">
      <ToolButton tool="select" />
      <ToolButton tool="pan" />
      <span aria-hidden="true" className="mx-1 h-5 border-l border-[var(--editor-divider)]" />
      <ToolButton tool="text" />
      <ToolButton tool="image-stamp" />
      <ToolButton tool="highlight" className="hidden min-[900px]:inline-flex" />
      <ToolMenu label="Insert" items={insertTools} />
      <ToolMenu label="Mark up" items={markupTools} onReview={onWorkflow} />
      {viewMode === 'edit' && tools[tool].panel && (
        <Button data-tool-options variant="ghost" className="workspace-tool ml-auto" aria-pressed={panelOpen}
          onClick={() => panelOpen ? useUIStore.setState({ propertiesPanelOpen: false }) : openToolPanel()}>
          <PanelRight aria-hidden="true" />{tools[tool].panel === 'defaults' ? 'Tool options' : tools[tool].label}
        </Button>
      )}
    </nav>
  );
}

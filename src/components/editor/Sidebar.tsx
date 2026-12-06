'use client';

import { useRef } from 'react';
import { Columns2, Layers, X } from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import PageStrip from './PageStrip';
import ObjectsNavigator from './ObjectsNavigator';

export default function Sidebar() {
  const open = useUIStore((state) => state.sidebarOpen);
  const navigator = useUIStore((state) => state.navigator);
  const rail = useRef<HTMLDivElement>(null);

  const close = () => {
    useUIStore.setState({ sidebarOpen: false });
    rail.current?.querySelector<HTMLButtonElement>(`[data-navigator="${navigator}"]`)?.focus();
  };

  return (
    <aside aria-label="Page navigation" className={`hidden shrink-0 flex-col border-r border-[var(--editor-divider)] bg-white md:flex
      ${open ? 'w-[200px] min-[1200px]:w-[216px]' : 'w-12 min-[1200px]:w-14'}`}>
      <div ref={rail} className={`flex gap-1 p-1 ${open ? 'items-center' : 'flex-col'}`}>
        {(['pages', 'objects'] as const).map((section) => {
          const Icon = section === 'pages' ? Columns2 : Layers;
          const label = section === 'pages' ? 'Pages' : 'Objects';
          const expanded = open && navigator === section;
          return (
            <button key={section} type="button" data-navigator={section} aria-expanded={expanded} aria-label={label} title={label}
              className={`workspace-tool flex min-h-10 flex-1 items-center justify-center gap-1 rounded-md ${expanded ? 'bg-[var(--editor-selected)] text-[var(--editor-primary)]' : ''}`}
              onClick={() => useUIStore.setState({
                sidebarOpen: !expanded,
                navigator: section,
                ...(!expanded && window.innerWidth < 1200 && { propertiesPanelOpen: false }),
              })}>
              <Icon aria-hidden="true" />{open && label}
            </button>
          );
        })}
        {open && <button type="button" className="workspace-icon" aria-label="Close navigator" onClick={close}><X /></button>}
      </div>
      {open && <div className="flex min-h-0 flex-1 flex-col" onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        close();
      }}>{navigator === 'pages' ? <PageStrip /> : <ObjectsNavigator />}</div>}
    </aside>
  );
}

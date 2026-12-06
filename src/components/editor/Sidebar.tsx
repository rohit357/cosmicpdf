'use client';

import { Columns2, X } from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import PageStrip from './PageStrip';
import { useRef } from 'react';

export default function Sidebar() {
  const open = useUIStore((state) => state.sidebarOpen);
  const toggleRef = useRef<HTMLButtonElement>(null);
  return (
    <aside aria-label="Page navigation" className={`hidden shrink-0 flex-col border-r border-[var(--editor-divider)] bg-white md:flex
      ${open ? 'w-[200px] min-[1200px]:w-[216px]' : 'w-12 min-[1200px]:w-14'}`}>
      <button ref={toggleRef} type="button" aria-expanded={open} aria-label={open ? 'Close pages' : 'Pages'}
        title={open ? 'Close pages' : 'Pages'}
        className={`workspace-tool flex min-h-11 items-center gap-2 px-3 ${open ? '' : 'justify-center'}`}
        onClick={() => useUIStore.setState({
          sidebarOpen: !open,
          ...(!open && window.innerWidth < 1200 && { propertiesPanelOpen: false }),
        })}>
        <Columns2 aria-hidden="true" />
        {open && <><span className="flex-1 text-left font-semibold">Pages</span><X aria-hidden="true" /></>}
      </button>
      {open && <div className="flex min-h-0 flex-1 flex-col" onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        useUIStore.setState({ sidebarOpen: false });
        toggleRef.current?.focus();
      }}><PageStrip /></div>}
    </aside>
  );
}

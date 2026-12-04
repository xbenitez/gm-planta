import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { DemoBanner } from '@/components/common/DemoBanner';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/utils/cn';

export function AppLayout() {
  const { mode } = useAuth();
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-full">
      {mode === 'demo' && <DemoBanner />}
      <div className="flex">
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 border-r border-border bg-surface lg:block">
          <Sidebar />
        </aside>
        {open && <div className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
        <aside className={cn('fixed inset-y-0 left-0 z-50 w-64 border-r border-border bg-surface transition-transform lg:hidden', open ? 'translate-x-0' : '-translate-x-full')}>
          <Sidebar onNavigate={() => setOpen(false)} />
        </aside>
        <div className="min-w-0 flex-1">
          <Topbar onMenu={() => setOpen(true)} />
          <main className="mx-auto max-w-[1400px] px-4 py-6 lg:px-6">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}

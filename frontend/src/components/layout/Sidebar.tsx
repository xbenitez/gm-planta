import { NavLink } from 'react-router-dom';
import { NAV_ITEMS } from '@/config/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { Logo } from '@/components/common/Logo';
import { cn } from '@/utils/cn';
import { ROLE_DEFINITIONS } from '@shared/roles';

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { has, primaryRole } = useAuth();
  const items = NAV_ITEMS.filter((i) => i.anyOf.some(has));
  return (
    <nav aria-label="Navegación principal" className="flex h-full flex-col gap-1 p-3">
      <div className="mb-4 px-2 pt-2">
        <Logo />
      </div>
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === '/'}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
              isActive ? 'bg-primary/12 font-medium text-primary' : 'text-muted hover:bg-surface-2 hover:text-text',
            )
          }
        >
          <item.icon className="size-4.5" aria-hidden />
          {item.label}
        </NavLink>
      ))}
      <div className="mt-auto rounded-lg border border-border bg-bg/40 p-3 text-xs">
        <div className="text-muted">Nivel de acceso</div>
        <div className="font-medium text-text">{primaryRole ? ROLE_DEFINITIONS[primaryRole].label : '—'}</div>
      </div>
    </nav>
  );
}

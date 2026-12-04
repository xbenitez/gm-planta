import { Bell, LogOut, Menu, RefreshCw, User } from 'lucide-react';
import { Link } from 'react-router-dom';
import { brand } from '@/config/brand';
import { useAuth } from '@/contexts/AuthContext';
import { useInstallations } from '@/contexts/InstallationContext';
import { useRefresh } from '@/contexts/RefreshContext';
import { useNow } from '@/hooks/useNow';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/utils/format';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const { me, api, has, logout } = useAuth();
  const { installations, selectedId, select } = useInstallations();
  const { refresh, signal } = useRefresh();
  const now = useNow(30_000);
  const alerts = useAsync(() => api.listAlerts({ status: ['ABIERTA'] }), [api, signal], { poll: true, enabled: has('alerts:view') });
  const openCount = alerts.data?.length ?? 0;
  const clientName = me?.memberships[0]?.organizationName ?? (me?.globalRole ? 'Todas las organizaciones' : '—');

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-bg/85 backdrop-blur">
      <div className="flex items-center gap-3 px-4 py-3 lg:px-6">
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={onMenu} aria-label="Abrir menú">
          <Menu />
        </Button>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-base font-bold tracking-wider">{brand.productName}</span>
            <span className="hidden truncate text-xs text-muted md:inline">{brand.tagline}</span>
          </div>
          <div className="truncate text-xs text-muted">
            <span className="text-text/80">{clientName}</span>
            <span className="mx-1.5">·</span>
            <time dateTime={new Date(now).toISOString()}>{formatDateTime(now)}</time>
            <span className="ml-1 hidden sm:inline">(America/Guayaquil)</span>
          </div>
        </div>
        {installations.length > 0 && (
          <Select aria-label="Instalación" className="hidden w-52 sm:block" value={selectedId ?? ''} onChange={(e) => select(e.target.value)}>
            {installations.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </Select>
        )}
        <Button variant="ghost" size="icon" onClick={refresh} aria-label="Actualizar datos" title="Actualizar datos">
          <RefreshCw />
        </Button>
        {has('alerts:view') && (
          <Link to="/alertas" className="relative rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-text" aria-label={`Alertas abiertas: ${openCount}`}>
            <Bell className="size-4" />
            {openCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex size-4.5 items-center justify-center rounded-full bg-danger text-[10px] font-bold text-white">{openCount}</span>
            )}
          </Link>
        )}
        <div className="hidden items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 text-xs md:flex" title={me?.email}>
          <User className="size-3.5 text-muted" />
          <span className="max-w-36 truncate">{me?.displayName || me?.email}</span>
        </div>
        <Button variant="ghost" size="icon" onClick={() => void logout()} aria-label="Cerrar sesión" title="Cerrar sesión">
          <LogOut />
        </Button>
      </div>
      {installations.length > 0 && (
        <div className="px-4 pb-3 sm:hidden">
          <Select aria-label="Instalación (móvil)" value={selectedId ?? ''} onChange={(e) => select(e.target.value)}>
            {installations.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </Select>
        </div>
      )}
    </header>
  );
}

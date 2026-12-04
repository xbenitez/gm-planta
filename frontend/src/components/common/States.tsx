import { AlertOctagon, Inbox, Loader2, Lock, ServerCrash, Settings2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/services/api/types';
import { cn } from '@/utils/cn';

function Shell({ icon, title, children, tone = 'muted', className }: { icon: ReactNode; title: string; children?: ReactNode; tone?: 'muted' | 'danger' | 'warn'; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-2 rounded-card border border-dashed border-border px-6 py-10 text-center', className)}>
      <div className={cn('rounded-full p-3', tone === 'danger' ? 'bg-danger/10 text-danger' : tone === 'warn' ? 'bg-warn/10 text-warn' : 'bg-surface-2 text-muted')}>{icon}</div>
      <p className="font-medium">{title}</p>
      {children && <div className="max-w-md text-sm text-muted">{children}</div>}
    </div>
  );
}

export function LoadingState({ label = 'Cargando…', className }: { label?: string; className?: string }) {
  return (
    <div role="status" className={cn('flex items-center justify-center gap-2 py-10 text-sm text-muted', className)}>
      <Loader2 className="size-4 animate-spin" aria-hidden /> {label}
    </div>
  );
}

export function EmptyState({ title = 'Sin datos', children, className }: { title?: string; children?: ReactNode; className?: string }) {
  return <Shell icon={<Inbox className="size-5" />} title={title} className={className}>{children}</Shell>;
}

export function NoPermissionState() {
  return (
    <Shell icon={<Lock className="size-5" />} title="Sin permisos" tone="warn">
      Su nivel de acceso no permite ver esta sección. Si lo necesita, solicítelo a su administrador.
    </Shell>
  );
}

export function NotConfiguredState({ children }: { children?: ReactNode }) {
  return (
    <Shell icon={<Settings2 className="size-5" />} title="Dispositivo no configurado">
      {children ?? 'Este dispositivo aún no tiene token. Un administrador debe generarlo en Administración → Dispositivos.'}
    </Shell>
  );
}

export function ErrorState({ error, onRetry, className }: { error: Error | string; onRetry?: () => void; className?: string }) {
  const e = typeof error === 'string' ? new Error(error) : error;
  const api = e instanceof ApiError ? e : null;
  if (api?.status === 403) return <NoPermissionState />;
  if (api?.code === 'DISPOSITIVO_NO_CONFIGURADO') return <NotConfiguredState />;
  const unavailable = api && (api.status === 0 || api.status >= 500);
  return (
    <Shell
      icon={unavailable ? <ServerCrash className="size-5" /> : <AlertOctagon className="size-5" />}
      title={unavailable ? 'Servicio no disponible' : 'Ocurrió un error'}
      tone="danger"
      className={className}
    >
      <p>{e.message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>
          Reintentar
        </Button>
      )}
    </Shell>
  );
}

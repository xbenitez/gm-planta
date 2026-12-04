import { ArrowRight } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { computeFreshness } from '@shared/telemetry';
import type { DeviceWithSensors } from '@shared/types';
import { useAuth } from '@/contexts/AuthContext';
import { useRefresh } from '@/contexts/RefreshContext';
import { useAsync } from '@/hooks/useAsync';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States';
import { FreshnessBadge } from '@/components/common/StatusBadge';
import { Card } from '@/components/ui/card';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { formatRelative } from '@/utils/format';

const freshnessOf = (d: DeviceWithSensors) =>
  computeFreshness({
    linked: !!d.credentialId && d.status !== 'INACTIVO',
    lastTs: d.lastSeenAt,
    expectedIntervalMinutes: d.expectedReportIntervalMinutes,
    staleFactor: d.staleFactor,
    now: Date.now(),
  });

const variables = (d: DeviceWithSensors) => {
  const v = d.sensors.filter((s) => s.visible).map((s) => s.name);
  return v.length ? v.join(', ') : 'Sin configurar';
};

const lastSeen = (d: DeviceWithSensors) => (d.lastSeenAt ? formatRelative(d.lastSeenAt) : 'Nunca');

export function DevicesPage() {
  const { api } = useAuth();
  const { signal } = useRefresh();
  const navigate = useNavigate();
  const q = useAsync(() => api.listDevices(), [api, signal]);
  return (
    <div>
      <PageHeader title="Monitores" description="Dispositivos autorizados para su usuario. Pulse uno para ver su dashboard en tiempo real." />
      {q.loading && <LoadingState />}
      {q.error && <ErrorState error={q.error} onRetry={q.reload} />}
      {q.data && q.data.length === 0 && <EmptyState title="Sin dispositivos autorizados" />}
      {q.data && q.data.length > 0 && (
        <>
          {/* Móvil: tarjetas */}
          <div className="space-y-3 md:hidden">
            {q.data.map((d) => (
              <Link key={d.id} to={`/monitores/${d.id}`} className="block rounded-xl border border-border bg-surface p-4 hover:border-primary/50">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-mono font-semibold">{d.name}</div>
                  <FreshnessBadge status={freshnessOf(d)} />
                </div>
                <div className="mt-1 text-xs text-muted">{d.installationName} · cada {d.expectedReportIntervalMinutes ?? '—'} min · última conexión: {lastSeen(d)}</div>
                <div className="mt-2 text-sm text-muted">{variables(d)}</div>
              </Link>
            ))}
          </div>
          {/* Escritorio: tabla */}
          <Card className="hidden md:block">
            <Table>
              <THead>
                <tr>
                  <TH>Dispositivo</TH>
                  <TH>Instalación</TH>
                  <TH>Variables</TH>
                  <TH>Frecuencia</TH>
                  <TH>Estado</TH>
                  <TH />
                </tr>
              </THead>
              <TBody>
                {q.data.map((d) => (
                  <TR key={d.id} className="cursor-pointer" onClick={() => navigate(`/monitores/${d.id}`)}>
                    <TD>
                      <div className="font-mono font-semibold">{d.name}</div>
                      <div className="text-xs text-muted">{d.description}</div>
                    </TD>
                    <TD className="text-muted">{d.installationName}</TD>
                    <TD className="text-muted">{variables(d)}</TD>
                    <TD className="whitespace-nowrap text-muted">{d.expectedReportIntervalMinutes ? `${d.expectedReportIntervalMinutes} min` : 'Pendiente'}</TD>
                    <TD>
                      <FreshnessBadge status={freshnessOf(d)} />
                      <div className="mt-1 text-xs text-muted">{lastSeen(d)}</div>
                    </TD>
                    <TD className="text-right">
                      <Link to={`/monitores/${d.id}`} className="inline-flex items-center gap-1 text-sm text-primary hover:underline" onClick={(e) => e.stopPropagation()}>
                        Abrir <ArrowRight className="size-3.5" />
                      </Link>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </>
      )}
    </div>
  );
}

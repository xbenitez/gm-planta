import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useRefresh } from '@/contexts/RefreshContext';
import { useAsync } from '@/hooks/useAsync';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState, LoadingState } from '@/components/common/States';
import { FreshnessBadge, CalibrationBadge } from '@/components/common/StatusBadge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { HistoryPanel } from '@/components/devices/HistoryPanel';
import { SafetyDisclaimer } from '@/components/common/Disclaimer';
import { formatDateTime, formatRelative, formatValue } from '@/utils/format';

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm">{value}</dd>
    </div>
  );
}

export function DeviceDetailPage() {
  const { deviceId = '' } = useParams();
  const { api } = useAuth();
  const { signal } = useRefresh();
  const ov = useAsync(() => api.getLatest(deviceId), [api, deviceId, signal], { poll: true });

  if (ov.loading && !ov.data) return <LoadingState />;
  if (ov.error && !ov.data) return <ErrorState error={ov.error} onRetry={ov.reload} />;
  if (!ov.data) return null;
  const { device: d, latest, lastTs, freshness, error } = ov.data;

  return (
    <div className="space-y-6">
      <Link to="/monitores" className="inline-flex items-center gap-1 text-sm text-muted hover:text-text">
        <ArrowLeft className="size-4" /> Monitores
      </Link>
      <PageHeader title={d.name} description={d.description} actions={<FreshnessBadge status={freshness} />} />

      <Card>
        <CardHeader>
          <CardTitle>Información general</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Info label="Instalación" value={d.installationName} />
            <Info label="Identificador interno" value={<code className="text-xs">{d.id}</code>} />
            <Info label="Número de sensores" value={d.sensors.length} />
            <Info label="Frecuencia configurada" value={d.expectedReportIntervalMinutes ? `Cada ${d.expectedReportIntervalMinutes} min (atrasado > ${d.staleFactor}×)` : 'Pendiente de verificar en firmware'} />
            <Info label="Última medición" value={`${formatDateTime(lastTs, true)}${lastTs ? ` · ${formatRelative(lastTs)}` : ''}`} />
            <Info label="Hardware" value={d.hardware || '—'} />
            <Info label="Vinculación" value={d.thingsboardDeviceId ? 'Vinculado a ThingsBoard' : 'Pendiente de vinculación'} />
            <Info label="Cliente" value={d.organizationName} />
          </dl>
          {error && <p className="mt-4 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
        </CardContent>
      </Card>

      {d.sensors.length > 0 && (
        <div>
          <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">Variables monitoreadas</h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {d.sensors
              .filter((s) => s.visible)
              .map((s) => {
                const l = latest.find((x) => x.key === s.telemetryKey);
                return (
                  <Card key={s.id} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium">{s.name}</div>
                        <div className="truncate text-xs text-muted">{s.variable || s.telemetryKey}</div>
                      </div>
                      {s.channel && <span className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-muted">{s.channel}</span>}
                    </div>
                    <div className="mt-3">
                      <span className="tabular text-3xl font-semibold">{l?.value !== null && l?.value !== undefined ? formatValue(l.value, 3) : (l?.raw ?? '—')}</span>
                      <span className="ml-1 text-sm text-muted">{s.unit}</span>
                    </div>
                    <div className="mt-1 text-xs text-muted">{l?.ts ? formatDateTime(l.ts, true) : 'Sin mediciones'}</div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <CalibrationBadge status={s.calibrationStatus} />
                      <code className="text-[10px] text-muted">{s.telemetryKey}</code>
                    </div>
                    {s.description && <p className="mt-2 text-xs text-muted">{s.description}</p>}
                  </Card>
                );
              })}
          </div>
        </div>
      )}

      <HistoryPanel device={d} />
      <SafetyDisclaimer />
    </div>
  );
}

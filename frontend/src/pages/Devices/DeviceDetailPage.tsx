import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { DeviceOverview } from '@shared/types';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useRefresh } from '@/contexts/RefreshContext';
import { useAsync } from '@/hooks/useAsync';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState, LoadingState } from '@/components/common/States';
import { FreshnessBadge } from '@/components/common/StatusBadge';
import { SensorWidget } from '@/components/widgets/SensorWidget';
import { AttributesCard } from '@/components/widgets/AttributesCard';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { HistoryPanel } from '@/components/devices/HistoryPanel';
import { SafetyDisclaimer } from '@/components/common/Disclaimer';
import { formatDateTime, formatRelative } from '@/utils/format';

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
  const [live, setLive] = useState<DeviceOverview | null>(null);
  // Tiempo real (modo LIVE): los valores se actualizan en cuanto el dispositivo los envía.
  useEffect(() => {
    setLive(null);
    if (!api.watchLatest) return;
    return api.watchLatest(deviceId, setLive, () => setLive(null));
  }, [api, deviceId]);
  const current = live ?? ov.data;
  const chartKeys = (current?.device.sensors ?? []).filter((s) => s.visible && s.widget === 'chart').map((s) => s.telemetryKey);
  const day = useAsync(
    () => api.getHistory(deviceId, { keys: chartKeys, startTs: Date.now() - 86_400_000, endTs: Date.now(), agg: 'NONE' }),
    [api, deviceId, chartKeys.join(','), current?.lastTs ?? 0],
    { enabled: chartKeys.length > 0 && !!current?.device.credentialId },
  );

  if (ov.loading && !current) return <LoadingState />;
  if (ov.error && !current)
    return (
      <div className="space-y-4">
        <Link to="/monitores" className="inline-flex items-center gap-1 text-sm text-muted hover:text-text">
          <ArrowLeft className="size-4" /> Volver a Monitores
        </Link>
        <ErrorState error={ov.error} onRetry={ov.reload} />
      </div>
    );
  if (!current) return null;
  const { device: d, latest, lastTs, freshness, error } = current;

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
            <Info label="ID del dispositivo" value={<code className="text-xs">{d.id}</code>} />
            <Info label="Número de sensores" value={d.sensors.length} />
            <Info label="Frecuencia configurada" value={d.expectedReportIntervalMinutes ? `Cada ${d.expectedReportIntervalMinutes} min (atrasado > ${d.staleFactor}×)` : 'Pendiente de verificar en firmware'} />
            <Info label="Última medición" value={`${formatDateTime(lastTs, true)}${lastTs ? ` · ${formatRelative(lastTs)}` : ''}`} />
            <Info label="Hardware" value={d.hardware || '—'} />
            <Info label="Credencial" value={d.credentialId ? `Token emitido (${d.credentialId})` : 'Sin token'} />
            <Info label="Última conexión" value={d.lastSeenAt ? `${formatDateTime(d.lastSeenAt, true)} · ${formatRelative(d.lastSeenAt)}` : 'Nunca'} />
            <Info label="Cliente" value={d.organizationName} />
          </dl>
          {error && <p className="mt-4 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
        </CardContent>
      </Card>

      {d.sensors.some((s) => s.visible) && (
        <div>
          <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">Dashboard</h2>
          {freshness === 'ATRASADO' && lastTs && (
            <p className="mb-3 rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-sm text-warn">
              Sin datos nuevos desde {formatDateTime(lastTs)} ({formatRelative(lastTs)}). Los valores mostrados son de la última medición recibida, no son actuales.
            </p>
          )}
          <div className={`grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 ${freshness === 'ATRASADO' ? 'opacity-60' : ''}`}>
            {d.sensors
              .filter((s) => s.visible)
              .map((s) => (
                <SensorWidget key={s.id} sensor={s} latest={latest.find((x) => x.key === s.telemetryKey)} history={day.data?.series[s.telemetryKey]} />
              ))}
          </div>
        </div>
      )}

      <AttributesCard device={d} />

      <HistoryPanel device={d} />
      <SafetyDisclaimer />
    </div>
  );
}

import { ArrowRight, Cpu } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { DeviceOverview, TelemetryPoint } from '@shared/types';
import { Card } from '@/components/ui/card';
import { FreshnessBadge, CalibrationBadge } from '@/components/common/StatusBadge';
import { Sparkline } from '@/components/charts/Sparkline';
import { formatDateTime, formatRelative, formatValue } from '@/utils/format';
import { useAuth } from '@/contexts/AuthContext';
import { useAsync } from '@/hooks/useAsync';
import { useRefresh } from '@/contexts/RefreshContext';

export function DeviceCard({ overview }: { overview: DeviceOverview }) {
  const { api, has } = useAuth();
  const { signal } = useRefresh();
  const d = overview.device;
  const sensors = d.sensors.filter((s) => s.visible);
  const primary = sensors[0];
  const linked = overview.freshness !== 'NO_CONFIGURADO';
  const canSpark = linked && !!primary && has('history:view') && overview.freshness !== 'ERROR_CONSULTA';
  const spark = useAsync<TelemetryPoint[]>(
    async () => {
      const now = Date.now();
      const h = await api.getHistory(d.id, { keys: [primary!.telemetryKey], startTs: now - 86_400_000, endTs: now, agg: 'NONE' });
      return h.series[primary!.telemetryKey] ?? [];
    },
    [api, d.id, primary?.telemetryKey, signal, overview.lastTs],
    { enabled: canSpark },
  );

  return (
    <Card className="gm-fade-in flex min-w-0 flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Cpu className="size-4 text-primary" aria-hidden />
            <h3 className="font-mono font-semibold tracking-wide">{d.name}</h3>
          </div>
          <p className="mt-0.5 truncate text-sm text-muted">{d.description}</p>
        </div>
        <FreshnessBadge status={overview.freshness} />
      </div>

      <div className="mt-4 flex-1 space-y-2.5">
        {!linked && <p className="text-sm text-muted">Pendiente de vinculación con ThingsBoard. Un administrador debe registrar su identificador real.</p>}
        {overview.error && <p className="text-sm text-danger">{overview.error}</p>}
        {linked && !overview.error && sensors.length === 0 && <p className="text-sm text-muted">Sin variables configuradas.</p>}
        {linked &&
          !overview.error &&
          sensors.map((s) => {
            const l = overview.latest.find((x) => x.key === s.telemetryKey);
            return (
              <div key={s.id} className="flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-sm">{s.name}</div>
                  <div className="truncate text-xs text-muted">{s.variable || s.telemetryKey}</div>
                </div>
                <div className="text-right">
                  <span className="tabular text-xl font-semibold">{l?.value !== null && l?.value !== undefined ? formatValue(l.value) : l?.raw ?? '—'}</span>
                  <span className="ml-1 text-xs text-muted">{s.unit}</span>
                </div>
              </div>
            );
          })}
      </div>

      {canSpark && (
        <div className="mt-3">
          <Sparkline points={spark.data ?? []} />
          <p className="text-[11px] text-muted">Últimas 24 h · {primary.name}</p>
        </div>
      )}

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted">
        <div className="min-w-0">
          <div className="truncate" title={formatDateTime(overview.lastTs, true)}>
            Última medición: {formatDateTime(overview.lastTs)}
          </div>
          <div>
            {overview.lastTs ? formatRelative(overview.lastTs) : ''}
            {d.expectedReportIntervalMinutes ? ` · cada ${d.expectedReportIntervalMinutes} min` : ' · frecuencia sin configurar'}
          </div>
        </div>
        <Link to={`/monitores/${d.id}`} className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 font-medium text-primary hover:bg-primary/10">
          Ver detalle <ArrowRight className="size-3.5" />
        </Link>
      </div>
      {primary && primary.calibrationStatus !== 'CALIBRADO' && linked && (
        <div className="mt-2">
          <CalibrationBadge status={primary.calibrationStatus} />
        </div>
      )}
    </Card>
  );
}

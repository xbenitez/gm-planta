/**
 * Widget de una variable en el dashboard del dispositivo: indicador (gauge),
 * valor grande o mini gráfica de las últimas 24 h, según la configuración del sensor.
 */
import type { LatestValue, Sensor, TelemetryPoint } from '@shared/types';
import { Card } from '@/components/ui/card';
import { CalibrationBadge } from '@/components/common/StatusBadge';
import { Sparkline } from '@/components/charts/Sparkline';
import { formatDateTime, formatValue } from '@/utils/format';
import { Gauge } from './Gauge';

const decimalsFor = (s: Sensor) => (s.unit === 'V' ? 3 : s.unit === 'ADC' || s.unit === 'mV' || s.unit === 'cuentas' ? 0 : 2);

export function SensorWidget({ sensor: s, latest, history }: { sensor: Sensor; latest: LatestValue | undefined; history: TelemetryPoint[] | undefined }) {
  const value = latest?.value ?? null;
  const d = decimalsFor(s);
  const widget = s.widget ?? 'value';
  return (
    <Card className="flex min-w-0 flex-col p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium">{s.name}</div>
          <div className="truncate text-xs text-muted" title={s.variable}>{s.variable || s.telemetryKey}</div>
        </div>
        {s.channel && <span className="shrink-0 rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-muted">{s.channel}</span>}
      </div>
      <div className="mt-3 flex-1">
        {widget === 'gauge' ? (
          <Gauge value={value} min={s.minDisplay} max={s.maxDisplay} unit={s.unit} decimals={d} />
        ) : (
          <div>
            <span className="tabular text-3xl font-semibold">{value !== null ? formatValue(value, d) : (latest?.raw ?? '—')}</span>
            <span className="ml-1 text-sm text-muted">{s.unit}</span>
          </div>
        )}
        {widget === 'chart' && <div className="mt-2"><Sparkline points={history ?? []} height={56} /></div>}
      </div>
      <div className="mt-2 text-xs text-muted">{latest?.ts ? formatDateTime(latest.ts, true) : 'Sin mediciones'}</div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <CalibrationBadge status={s.calibrationStatus} />
        <code className="text-[10px] text-muted">{s.telemetryKey}</code>
      </div>
    </Card>
  );
}

/**
 * Panel de análisis histórico de un dispositivo: selección de variables,
 * período, gráfico, estadísticas y exportación CSV.
 */
import { Download } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { DeviceWithSensors } from '@shared/types';
import { useAuth } from '@/contexts/AuthContext';
import { useRefresh } from '@/contexts/RefreshContext';
import { useAsync } from '@/hooks/useAsync';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { TimeSeriesChart } from '@/components/charts/TimeSeriesChart';
import { EmptyState, ErrorState, LoadingState, NotConfiguredState } from '@/components/common/States';
import { StatsTable } from './StatsTable';
import { TimeRangePicker, presetRange, type TimeRange } from './TimeRangePicker';
import { formatDateTime } from '@/utils/format';
import { cn } from '@/utils/cn';

export function HistoryPanel({ device }: { device: DeviceWithSensors }) {
  const { api, has, mode } = useAuth();
  const { signal } = useRefresh();
  const sensors = device.sensors.filter((s) => s.visible);
  const [selected, setSelected] = useState<string[]>(() => sensors.slice(0, 1).map((s) => s.telemetryKey));
  const [range, setRange] = useState<TimeRange>(() => presetRange('24h'));
  const [notice, setNotice] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    setSelected(sensors.slice(0, 1).map((s) => s.telemetryKey));
  }, [device.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const effectiveRange = useMemo(() => (range.preset === 'custom' ? range : presetRange(range.preset)), [range, signal]); // eslint-disable-line react-hooks/exhaustive-deps
  const linked = !!device.thingsboardDeviceId;
  const h = useAsync(() => api.getHistory(device.id, { keys: selected, ...effectiveRange }), [api, device.id, selected.join(','), effectiveRange.startTs, effectiveRange.endTs], {
    enabled: linked && selected.length > 0,
  });

  const toggle = (key: string) => {
    setNotice(null);
    if (selected.includes(key)) return setSelected(selected.filter((k) => k !== key));
    const units = new Set(sensors.filter((s) => [...selected, key].includes(s.telemetryKey)).map((s) => s.unit || 'sin unidad'));
    if (units.size > 2) return setNotice('Solo se pueden comparar variables con, como máximo, dos unidades distintas (dos ejes).');
    if (selected.length >= 4) return setNotice('Máximo 4 variables por gráfico.');
    setSelected([...selected, key]);
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const blob = await api.downloadHistoryCsv(device.id, { keys: selected, ...effectiveRange, agg: 'NONE' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${device.name.replace(/[^\w-]+/g, '_')}_${new Date(effectiveRange.startTs).toISOString().slice(0, 10)}${mode === 'demo' ? '_DEMO' : ''}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  if (!linked) return <NotConfiguredState />;
  if (!sensors.length) return <EmptyState title="Sin variables configuradas">Un administrador debe seleccionar las variables de telemetría a mostrar.</EmptyState>;

  const totalPoints = h.data ? Object.values(h.data.series).reduce((a, s) => a + s.length, 0) : 0;
  return (
    <Card>
      <CardHeader className="gap-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Evolución histórica</CardTitle>
          {has('history:export') && (
            <Button variant="secondary" size="sm" onClick={exportCsv} disabled={exporting || !selected.length}>
              <Download /> {exporting ? 'Exportando…' : 'Descargar CSV'}
            </Button>
          )}
        </div>
        <TimeRangePicker value={range} onChange={setRange} />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Variables">
          {sensors.map((s) => (
            <button
              key={s.telemetryKey}
              onClick={() => toggle(s.telemetryKey)}
              aria-pressed={selected.includes(s.telemetryKey)}
              className={cn(
                'cursor-pointer rounded-full border px-3 py-1 text-xs transition-colors',
                selected.includes(s.telemetryKey) ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted hover:text-text',
              )}
            >
              {s.name} <span className="opacity-70">({s.unit || 'sin unidad'})</span>
            </button>
          ))}
        </div>
        {notice && <p className="text-xs text-warn">{notice}</p>}
      </CardHeader>
      <CardContent className="space-y-5">
        {!selected.length && <EmptyState title="Seleccione al menos una variable" />}
        {selected.length > 0 && h.loading && <LoadingState label="Consultando históricos…" />}
        {selected.length > 0 && h.error && <ErrorState error={h.error} onRetry={h.reload} />}
        {selected.length > 0 && h.data && !h.loading && (
          <>
            {totalPoints === 0 ? (
              <EmptyState title="Sin mediciones en el período">No existen datos para las variables seleccionadas entre {formatDateTime(h.data.startTs)} y {formatDateTime(h.data.endTs)}.</EmptyState>
            ) : (
              <>
                <TimeSeriesChart
                  expectedIntervalMinutes={h.data.agg === 'NONE' ? device.expectedReportIntervalMinutes : h.data.interval ? h.data.interval / 60_000 : null}
                  series={selected
                    .map((k) => sensors.find((s) => s.telemetryKey === k)!)
                    .filter(Boolean)
                    .map((s) => ({ key: s.telemetryKey, label: s.name, unit: s.unit, points: h.data!.series[s.telemetryKey] ?? [] }))}
                />
                <p className="text-xs text-muted">
                  {h.data.agg === 'NONE' ? 'Datos sin agregar.' : `Promedios cada ${Math.round((h.data.interval ?? 0) / 60_000)} min por la extensión del rango; las estadísticas se calculan sobre esos promedios.`} Los cortes en la línea indican ausencia de mediciones (no se interpolan valores).
                </p>
              </>
            )}
            <StatsTable sensors={sensors.filter((s) => selected.includes(s.telemetryKey))} stats={h.data.stats} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

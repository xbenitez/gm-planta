/**
 * Gráfico de series temporales.
 * - Muestra vacíos de información (no interpola valores inexistentes).
 * - Si las variables tienen unidades distintas, usa dos ejes Y claramente rotulados (máx. 2 unidades).
 */
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { TelemetryPoint } from '@shared/types';
import { markGaps } from '@shared/telemetry';
import { formatAxisTime, formatDateTime, formatValue } from '@/utils/format';
import { SERIES_COLORS } from './palette';

export interface ChartSeries {
  key: string;
  label: string;
  unit: string;
  points: TelemetryPoint[];
}

export function TimeSeriesChart({ series, expectedIntervalMinutes, height = 320 }: { series: ChartSeries[]; expectedIntervalMinutes: number | null; height?: number }) {
  const units = [...new Set(series.map((s) => s.unit || 'sin unidad'))];
  const rowsByTs = new Map<number, Record<string, number | null>>();
  for (const s of series) {
    for (const p of markGaps(s.points, expectedIntervalMinutes)) {
      const row = rowsByTs.get(p.ts) ?? { ts: p.ts };
      row[s.key] = p.value;
      rowsByTs.set(p.ts, row);
    }
  }
  const data = [...rowsByTs.values()].sort((a, b) => (a.ts as number) - (b.ts as number));
  const span = data.length > 1 ? (data[data.length - 1].ts as number) - (data[0].ts as number) : 0;
  const axisFor = (s: ChartSeries) => (units.indexOf(s.unit || 'sin unidad') === 0 ? 'left' : 'right');

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: units.length > 1 ? 8 : 16, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--gm-border)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="ts"
            type="number"
            scale="time"
            domain={['dataMin', 'dataMax']}
            tickFormatter={(v: number) => formatAxisTime(v, span)}
            stroke="var(--gm-muted)"
            fontSize={11}
            minTickGap={40}
          />
          <YAxis yAxisId="left" stroke="var(--gm-muted)" fontSize={11} width={56} domain={['auto', 'auto']} label={{ value: units[0], angle: -90, position: 'insideLeft', fill: 'var(--gm-muted)', fontSize: 11 }} />
          {units.length > 1 && (
            <YAxis yAxisId="right" orientation="right" stroke="var(--gm-muted)" fontSize={11} width={56} domain={['auto', 'auto']} label={{ value: units[1], angle: 90, position: 'insideRight', fill: 'var(--gm-muted)', fontSize: 11 }} />
          )}
          <Tooltip
            contentStyle={{ background: 'var(--gm-surface)', border: '1px solid var(--gm-border)', borderRadius: 8, fontSize: 12 }}
            labelFormatter={(v) => formatDateTime(Number(v))}
            formatter={(value, name) => {
              const s = series.find((x) => x.label === name);
              return [value === null || value === undefined ? 'sin dato' : `${formatValue(Number(value), 3)} ${s?.unit ?? ''}`, name];
            }}
          />
          {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
          {series.map((s, i) => (
            <Line
              key={s.key}
              yAxisId={axisFor(s)}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={SERIES_COLORS[i % SERIES_COLORS.length]}
              strokeWidth={2}
              dot={s.points.length < 60 ? { r: 2 } : false}
              connectNulls={false}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

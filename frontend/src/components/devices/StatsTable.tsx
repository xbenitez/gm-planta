import type { SeriesStats, Sensor } from '@shared/types';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { formatDateTime, formatValue } from '@/utils/format';
import { CalibrationBadge } from '@/components/common/StatusBadge';

export function StatsTable({ sensors, stats }: { sensors: Sensor[]; stats: Record<string, SeriesStats> }) {
  return (
    <Table>
      <THead>
        <tr>
          <TH>Variable</TH>
          <TH className="text-right">Último</TH>
          <TH className="text-right">Promedio</TH>
          <TH className="text-right">Mínimo</TH>
          <TH className="text-right">Máximo</TH>
          <TH className="text-right">Mediciones</TH>
          <TH className="text-right">Variación</TH>
          <TH>Calibración</TH>
        </tr>
      </THead>
      <TBody>
        {sensors.map((s) => {
          const st = stats[s.telemetryKey];
          if (!st) return null;
          const u = s.unit ? ` ${s.unit}` : '';
          return (
            <TR key={s.telemetryKey}>
              <TD>
                <div className="font-medium">{s.name}</div>
                <div className="text-xs text-muted">{s.telemetryKey}</div>
                {st.insufficient && <div className="text-xs text-warn">Muestras insuficientes para estadísticas confiables</div>}
              </TD>
              <TD className="tabular text-right" title={formatDateTime(st.lastTs, true)}>{formatValue(st.last, 3)}{u}</TD>
              <TD className="tabular text-right">{formatValue(st.avg, 3)}{st.avg !== null ? u : ''}</TD>
              <TD className="tabular text-right">{formatValue(st.min, 3)}{st.min !== null ? u : ''}</TD>
              <TD className="tabular text-right">{formatValue(st.max, 3)}{st.max !== null ? u : ''}</TD>
              <TD className="tabular text-right">{st.count}</TD>
              <TD className="tabular text-right">{st.delta === null ? '—' : `${st.delta > 0 ? '+' : ''}${formatValue(st.delta, 3)}${u}`}</TD>
              <TD><CalibrationBadge status={s.calibrationStatus} /></TD>
            </TR>
          );
        })}
      </TBody>
    </Table>
  );
}

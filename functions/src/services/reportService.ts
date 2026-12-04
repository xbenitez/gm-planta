/**
 * reportService: resúmenes estadísticos por instalación/dispositivo
 * a partir de la telemetría real de ThingsBoard, y exportación CSV.
 */
import type { DataStore } from '../repositories/dataStore';
import type { ThingsboardService } from './thingsboardService';
import type { AppConfig } from '../config/env';
import type { DeviceReportSummary, DeviceWithSensors, ReportRecord, TelemetrySeries } from '../shared/types';
import { computeStats, toCsv } from '../shared/telemetry';
import { getDeviceHistory } from './telemetryService';

export async function buildReportSummary(
  tb: ThingsboardService,
  devices: DeviceWithSensors[],
  periodStart: number,
  periodEnd: number,
  config: AppConfig,
  now: number,
): Promise<{ summary: DeviceReportSummary[]; errors: string[] }> {
  const summary: DeviceReportSummary[] = [];
  const errors: string[] = [];
  for (const d of devices) {
    const sensors = d.sensors.filter((s) => s.visible);
    if (!d.thingsboardDeviceId || sensors.length === 0) {
      errors.push(`${d.name}: dispositivo no configurado.`);
      continue;
    }
    try {
      const h = await getDeviceHistory(tb, d, { keys: sensors.map((s) => s.telemetryKey), startTs: periodStart, endTs: periodEnd, agg: 'NONE' }, config, now);
      for (const s of sensors) {
        summary.push({
          deviceId: d.id,
          deviceName: d.name,
          key: s.telemetryKey,
          label: s.name,
          unit: s.unit,
          calibrationStatus: s.calibrationStatus,
          stats: h.stats[s.telemetryKey] ?? computeStats([]),
        });
      }
    } catch (err) {
      errors.push(`${d.name}: ${(err as Error).message}`);
    }
  }
  return { summary, errors };
}

export async function saveReport(store: DataStore, data: Omit<ReportRecord, 'id'>): Promise<ReportRecord> {
  return store.createReport(data);
}

/** CSV de series temporales en formato largo: timestamp, fecha ISO UTC, variable, valor. */
export function seriesToCsv(series: TelemetrySeries, labels: Record<string, { label: string; unit: string }> = {}): string {
  const rows: Array<Record<string, string | number | null>> = [];
  for (const [key, pts] of Object.entries(series)) {
    for (const p of pts) {
      rows.push({
        timestamp_ms: p.ts,
        fecha_utc: new Date(p.ts).toISOString(),
        variable: key,
        etiqueta: labels[key]?.label ?? key,
        unidad: labels[key]?.unit ?? '',
        valor: p.value ?? (p.raw ?? null),
      });
    }
  }
  rows.sort((a, b) => Number(a.timestamp_ms) - Number(b.timestamp_ms));
  return toCsv(rows, ['timestamp_ms', 'fecha_utc', 'variable', 'etiqueta', 'unidad', 'valor']);
}

export function summaryToCsv(summary: DeviceReportSummary[]): string {
  return toCsv(
    summary.map((s) => ({
      dispositivo: s.deviceName,
      variable: s.key,
      etiqueta: s.label,
      unidad: s.unit,
      calibracion: s.calibrationStatus,
      muestras: s.stats.count,
      ultimo: s.stats.last,
      ultimo_utc: s.stats.lastTs ? new Date(s.stats.lastTs).toISOString() : null,
      minimo: s.stats.min,
      maximo: s.stats.max,
      promedio: s.stats.avg === null ? null : Number(s.stats.avg.toFixed(4)),
      muestras_insuficientes: s.stats.insufficient ? 'si' : 'no',
    })),
    ['dispositivo', 'variable', 'etiqueta', 'unidad', 'calibracion', 'muestras', 'ultimo', 'ultimo_utc', 'minimo', 'maximo', 'promedio', 'muestras_insuficientes'],
  );
}

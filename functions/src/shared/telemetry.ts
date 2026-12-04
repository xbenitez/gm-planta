/**
 * Utilidades puras de telemetría (sin dependencias de Node ni del navegador).
 * Las usan el backend (normalización de ThingsBoard, alertas, reportes)
 * y el frontend (estado de los dispositivos en modo demostración y LIVE).
 */
import type { FreshnessStatus, SeriesStats, TelemetryPoint } from './types';

export const DEFAULT_STALE_FACTOR = 2;
export const MIN_SAMPLES_FOR_STATS = 3;

/**
 * Convierte un valor de ThingsBoard (a menudo cadena de texto) en número.
 * Devuelve null para vacíos, null, NaN, Infinity o textos no numéricos.
 * No aplica ninguna conversión física (ADC → ppm, etc.).
 */
export function toNumberOrNull(input: unknown): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  if (typeof input === 'boolean') return input ? 1 : 0;
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (trimmed === '' || trimmed.toLowerCase() === 'null' || trimmed.toLowerCase() === 'nan') return null;
  // Solo aceptamos números completos (rechaza "12abc").
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function toTimestampOrNull(input: unknown): number | null {
  const n = toNumberOrNull(input);
  if (n === null || n <= 0) return null;
  return Math.trunc(n);
}

/**
 * Estado de actualización de un dispositivo.
 * NO representa conectividad MQTT: solo indica si existen datos dentro
 * de la ventana esperada (intervalo × factor).
 */
export function computeFreshness(params: {
  linked: boolean;
  lastTs: number | null;
  expectedIntervalMinutes: number | null;
  staleFactor?: number;
  now: number;
  error?: boolean;
}): FreshnessStatus {
  if (!params.linked) return 'NO_CONFIGURADO';
  if (params.error) return 'ERROR_CONSULTA';
  if (params.lastTs === null) return 'SIN_MEDICIONES';
  if (params.expectedIntervalMinutes === null || params.expectedIntervalMinutes <= 0) return 'DESCONOCIDO';
  const factor = params.staleFactor && params.staleFactor > 0 ? params.staleFactor : DEFAULT_STALE_FACTOR;
  const windowMs = params.expectedIntervalMinutes * 60_000 * factor;
  return params.now - params.lastTs <= windowMs ? 'RECIENTE' : 'ATRASADO';
}

export function computeStats(points: TelemetryPoint[], minSamples = MIN_SAMPLES_FOR_STATS): SeriesStats {
  const valid = points
    .filter((p): p is TelemetryPoint & { value: number } => p.value !== null)
    .sort((a, b) => a.ts - b.ts);
  if (valid.length === 0) {
    return { count: 0, last: null, lastTs: null, avg: null, min: null, max: null, delta: null, insufficient: true };
  }
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (const p of valid) {
    sum += p.value;
    if (p.value < min) min = p.value;
    if (p.value > max) max = p.value;
  }
  const last = valid[valid.length - 1];
  const prev = valid.length > 1 ? valid[valid.length - 2] : null;
  return {
    count: valid.length,
    last: last.value,
    lastTs: last.ts,
    avg: sum / valid.length,
    min,
    max,
    delta: prev ? last.value - prev.value : null,
    insufficient: valid.length < minSamples,
  };
}

/**
 * Inserta puntos nulos donde falta una o más transmisiones esperadas,
 * para que los gráficos muestren el vacío en lugar de unir la línea.
 * No interpola valores.
 */
export function markGaps(points: TelemetryPoint[], expectedIntervalMinutes: number | null, factor = DEFAULT_STALE_FACTOR): TelemetryPoint[] {
  if (!expectedIntervalMinutes || points.length < 2) return [...points].sort((a, b) => a.ts - b.ts);
  const sorted = [...points].sort((a, b) => a.ts - b.ts);
  const maxGap = expectedIntervalMinutes * 60_000 * factor;
  const out: TelemetryPoint[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    if (cur.ts - prev.ts > maxGap) {
      out.push({ ts: prev.ts + Math.round((cur.ts - prev.ts) / 2), value: null, raw: null });
    }
    out.push(cur);
  }
  return out;
}

/** Elige agregación e intervalo razonables para rangos extensos. */
export function chooseAggregation(startTs: number, endTs: number): { agg: 'NONE' | 'AVG'; interval: number | null } {
  const span = endTs - startTs;
  const day = 86_400_000;
  if (span <= 2 * day) return { agg: 'NONE', interval: null };
  if (span <= 8 * day) return { agg: 'AVG', interval: 60 * 60_000 }; // 1 h
  if (span <= 31 * day) return { agg: 'AVG', interval: 3 * 60 * 60_000 }; // 3 h
  return { agg: 'AVG', interval: 24 * 60 * 60_000 }; // 1 día
}

export function toCsv(rows: Array<Record<string, string | number | null>>, columns: string[]): string {
  const esc = (v: string | number | null) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.join(',')];
  for (const r of rows) lines.push(columns.map((c) => esc(r[c] ?? null)).join(','));
  return lines.join('\n');
}

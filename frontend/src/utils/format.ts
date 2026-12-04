import { APP_TIMEZONE } from '@/config/app';

const dtf = new Intl.DateTimeFormat('es-EC', {
  timeZone: APP_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const dtfSec = new Intl.DateTimeFormat('es-EC', {
  timeZone: APP_TIMEZONE,
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
});
const timeShort = new Intl.DateTimeFormat('es-EC', { timeZone: APP_TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false });
const dayShort = new Intl.DateTimeFormat('es-EC', { timeZone: APP_TIMEZONE, day: '2-digit', month: 'short' });

/** Fecha y hora en America/Guayaquil a partir de epoch ms UTC. */
export function formatDateTime(ts: number | null | undefined, withSeconds = false): string {
  if (ts === null || ts === undefined) return '—';
  return (withSeconds ? dtfSec : dtf).format(new Date(ts));
}

export function formatAxisTime(ts: number, spanMs: number): string {
  return spanMs > 2 * 86_400_000 ? dayShort.format(new Date(ts)) : timeShort.format(new Date(ts));
}

export function formatRelative(ts: number | null | undefined, now = Date.now()): string {
  if (ts === null || ts === undefined) return 'sin datos';
  const diff = Math.max(0, now - ts);
  const m = Math.round(diff / 60_000);
  if (m < 1) return 'hace menos de 1 min';
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `hace ${h} h ${m % 60} min`;
  return `hace ${Math.floor(h / 24)} días`;
}

export function formatValue(v: number | null | undefined, decimals = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const d = Math.abs(v) >= 100 ? Math.min(decimals, 1) : decimals;
  return new Intl.NumberFormat('es-EC', { maximumFractionDigits: d }).format(v);
}

/** Convierte un valor de <input type="datetime-local"> (interpretado en la zona de la app) a epoch ms UTC. */
export function localInputToUtc(value: string): number | null {
  if (!value) return null;
  // America/Guayaquil es UTC-5 sin horario de verano.
  const t = Date.parse(`${value}:00-05:00`);
  return Number.isFinite(t) ? t : null;
}

export function utcToLocalInput(ts: number): string {
  const d = new Date(ts - 5 * 3_600_000);
  return d.toISOString().slice(0, 16);
}

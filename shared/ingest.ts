/**
 * Ingesta directa ESP8266 → Firestore.
 *
 * Estructura en Firestore (la misma que escribe el firmware):
 *   devices/{deviceId}                    → configuración + `latest` + `lastSeenAt` + `attributes`
 *   devices/{deviceId}/days/{YYYY-MM-DD}  → { readings: [{ ts, v: { clave: número } }] }  (día UTC)
 *
 * Un documento por día y dispositivo: consultar 30 días cuesta 30 lecturas,
 * lo que mantiene el proyecto dentro de la cuota gratuita (plan Spark).
 *
 * Credencial del dispositivo (tipo "access token" de ThingsBoard):
 *   token = "<credentialId>.<secreto>"
 *   El dispositivo inicia sesión en Firebase Auth con
 *   correo = deviceEmail(deviceId, credentialId) y contraseña = secreto.
 */
import type { Aggregation, TelemetryPoint, TelemetrySeries } from './types';
import { toNumberOrNull } from './telemetry';

export const DEVICE_ID_RE = /^[a-z0-9][a-z0-9-]{2,39}$/;
export const TELEMETRY_KEY_RE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
export const DEVICE_EMAIL_DOMAIN = 'dispositivos.gmplanta.app';
export const MAX_KEYS_PER_READING = 40;
export const MAX_READINGS_PER_DAY = 2000;

export const COLLECTIONS = {
  organizations: 'organizations',
  installations: 'installations',
  devices: 'devices',
  days: 'days',
  users: 'users',
  memberships: 'memberships',
  alertRules: 'alertRules',
  alertEvents: 'alertEvents',
  reports: 'reports',
  auditLogs: 'auditLogs',
} as const;

export function membershipId(organizationId: string, uid: string): string {
  return `${organizationId}_${uid}`;
}

export function isValidDeviceId(id: string): boolean {
  return DEVICE_ID_RE.test(id);
}

/** Propone un ID de dispositivo a partir del nombre ("MONITOR#1" → "monitor-1"). */
export function suggestDeviceId(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return base.length >= 3 ? base : `disp-${base || 'nuevo'}`;
}

export function deviceEmail(deviceId: string, credentialId: string): string {
  return `${deviceId}.${credentialId}@${DEVICE_EMAIL_DOMAIN}`;
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

/** Genera un token nuevo. `random` debe ser criptográficamente seguro (crypto.getRandomValues). */
export function generateDeviceToken(random: (n: number) => Uint8Array): { credentialId: string; secret: string; token: string } {
  const pick = (n: number) => Array.from(random(n), (b) => ALPHABET[b % ALPHABET.length]).join('');
  const credentialId = pick(8).toLowerCase().replace(/[^a-z0-9]/g, 'x');
  const secret = pick(32);
  return { credentialId, secret, token: `${credentialId}.${secret}` };
}

export function parseDeviceToken(token: string): { credentialId: string; secret: string } | null {
  const m = /^([a-z0-9]{8})\.([A-Za-z0-9]{32})$/.exec(token.trim());
  return m ? { credentialId: m[1], secret: m[2] } : null;
}

/** Día UTC (YYYY-MM-DD) del documento donde se guarda una lectura. */
export function dayKey(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

/** Días UTC que cubren [startTs, endTs]. */
export function daysInRange(startTs: number, endTs: number): string[] {
  const out: string[] = [];
  const d = new Date(Date.UTC(new Date(startTs).getUTCFullYear(), new Date(startTs).getUTCMonth(), new Date(startTs).getUTCDate()));
  while (d.getTime() <= endTs) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

export interface Reading {
  ts: number;
  v: Record<string, unknown>;
}

/** Convierte documentos diarios en series por clave, dentro del rango y ordenadas. */
export function readingsToSeries(readings: Reading[], keys: string[] | null, startTs: number, endTs: number): TelemetrySeries {
  const series: TelemetrySeries = {};
  if (keys) for (const k of keys) series[k] = [];
  const sorted = readings.filter((r) => typeof r?.ts === 'number' && r.ts >= startTs && r.ts <= endTs && r.v && typeof r.v === 'object');
  sorted.sort((a, b) => a.ts - b.ts);
  for (const r of sorted) {
    for (const [k, raw] of Object.entries(r.v)) {
      if (keys && !keys.includes(k)) continue;
      (series[k] ??= []).push({ ts: r.ts, value: toNumberOrNull(raw), raw: raw === null || raw === undefined ? null : String(raw) });
    }
  }
  return series;
}

/** Agrega una serie en ventanas de `intervalMs` (ts = inicio de la ventana). */
export function aggregate(points: TelemetryPoint[], intervalMs: number, agg: Exclude<Aggregation, 'NONE' | 'SUM' | 'COUNT'>): TelemetryPoint[] {
  const buckets = new Map<number, number[]>();
  for (const p of points) {
    if (p.value === null) continue;
    const b = Math.floor(p.ts / intervalMs) * intervalMs;
    const arr = buckets.get(b) ?? [];
    arr.push(p.value);
    buckets.set(b, arr);
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([ts, vals]) => {
      const value = agg === 'MIN' ? Math.min(...vals) : agg === 'MAX' ? Math.max(...vals) : vals.reduce((s, v) => s + v, 0) / vals.length;
      const rounded = Number(value.toFixed(4));
      return { ts, value: rounded, raw: String(rounded) };
    });
}

/** Valores más recientes enviados por el dispositivo (campo `latest` del documento). */
export interface DeviceLatest {
  ts: number;
  values: Record<string, unknown>;
}

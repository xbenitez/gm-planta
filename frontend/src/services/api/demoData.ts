/**
 * DATOS DEMOSTRATIVOS — SIMULADOS.
 *
 * Nada de este archivo representa mediciones reales. Se usa únicamente en
 * modo DEMO, donde la interfaz muestra siempre el aviso
 * "MODO DEMOSTRACIÓN — DATOS SIMULADOS".
 *
 * - Los equipos, variables y canales son los del firmware real (shared/catalog.ts).
 * - Los valores son señales sintéticas; todas las lecturas están sin calibrar.
 */
import type { AlertEvent, AlertRule, Device, Installation, Organization, Sensor, TelemetryPoint } from '@shared/types';
import { DEVICE_CATALOG } from '@shared/catalog';

export const DEMO_ORG: Organization = { id: 'demo-org', name: 'Cliente Demostración', status: 'ACTIVO', createdAt: Date.UTC(2026, 0, 1) };

export const DEMO_INSTALLATIONS: Installation[] = [
  {
    id: 'demo-inst-1',
    organizationId: DEMO_ORG.id,
    name: 'Planta Principal (demo)',
    location: 'Ubicación ilustrativa',
    description: 'Instalación ficticia para demostración.',
    status: 'ACTIVO',
    createdAt: Date.UTC(2026, 0, 1),
  },
];

const base = { organizationId: DEMO_ORG.id, installationId: 'demo-inst-1', staleFactor: 2, createdAt: Date.UTC(2026, 0, 1), updatedAt: Date.UTC(2026, 0, 1) };

/** Mismos equipos, variables y canales que el firmware real; los VALORES son simulados. */
export const DEMO_DEVICES: Device[] = DEVICE_CATALOG.map((d) => ({
  ...base,
  id: d.id,
  name: d.name,
  description: d.description,
  hardware: d.hardware,
  expectedReportIntervalMinutes: d.expectedReportIntervalMinutes,
  credentialId: 'demo0000',
  authUid: null,
  status: 'VINCULADO' as const,
  lastSeenAt: null,
  attributes: { fw: 'gm-planta-fw 2.0 (demo)', rssi: -58, ip: '192.168.1.50' },
}));

export const DEMO_SENSORS: Sensor[] = DEVICE_CATALOG.flatMap((d) =>
  d.sensors.map((s, order) => ({ ...s, id: `${d.id}-${s.telemetryKey}`, deviceId: d.id, organizationId: DEMO_ORG.id, order })),
);

/** Parámetros de la señal simulada por clave (derivados del rango de visualización). */
const SIGNALS: Record<string, { base: number; amp: number; noise: number; stepMin: number; decimals: number }> = Object.fromEntries(
  DEVICE_CATALOG.flatMap((d) =>
    d.sensors.map((s) => {
      const lo = s.minDisplay ?? 0;
      const span = (s.maxDisplay ?? 500) - lo;
      const decimals = span <= 10 ? 3 : span <= 300 ? 2 : 0;
      return [s.telemetryKey, { base: lo + span * 0.32, amp: span * 0.07, noise: span * 0.02, stepMin: d.expectedReportIntervalMinutes, decimals }];
    }),
  ),
);

function hash(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/** Hueco simulado de 3 h hace ~30 h, para mostrar cómo se ven los vacíos de datos. */
function inSimulatedGap(ts: number, now: number) {
  return ts > now - 31 * 3_600_000 && ts < now - 28 * 3_600_000;
}

export function demoSeries(key: string, startTs: number, endTs: number, now: number): TelemetryPoint[] {
  const sig = SIGNALS[key];
  if (!sig) return [];
  const step = sig.stepMin * 60_000;
  // Última transmisión simulada: alineada al paso y un poco antes de "ahora".
  const last = Math.floor((now - 7 * 60_000) / step) * step + 3 * 60_000;
  const out: TelemetryPoint[] = [];
  const first = Math.max(startTs, now - 120 * 86_400_000);
  let ts = last - Math.floor((last - first) / step) * step;
  while (ts <= Math.min(endTs, last)) {
    if (ts >= startTs && !inSimulatedGap(ts, now)) {
      const dayPhase = ((ts / 3_600_000) % 24) / 24;
      const v = sig.base + sig.amp * Math.sin(dayPhase * Math.PI * 2) + sig.noise * (hash(ts / step + key.length) * 2 - 1);
      const value = Number(v.toFixed(sig.decimals));
      out.push({ ts, value, raw: String(value) });
    }
    ts += step;
  }
  return out;
}

export function demoAlertRules(): AlertRule[] {
  const t = Date.UTC(2026, 0, 1);
  return [
    {
      id: 'demo-rule-1',
      organizationId: DEMO_ORG.id,
      deviceId: 'monitor-1',
      telemetryKey: 'CO_raw',
      name: 'Regla de ejemplo (demo): MQ-7 lectura ADC elevada',
      condition: 'GT',
      threshold: 340,
      severity: 'ADVERTENCIA',
      persistenceSamples: 2,
      notifyEmail: false,
      enabled: true,
      createdAt: t,
      updatedAt: t,
    },
  ];
}

export function demoAlertEvents(now: number): AlertEvent[] {
  return [
    {
      id: 'demo-ev-1',
      organizationId: DEMO_ORG.id,
      installationId: 'demo-inst-1',
      deviceId: 'monitor-1',
      ruleId: 'demo-rule-1',
      type: 'UMBRAL',
      telemetryKey: 'CO_raw',
      severity: 'ADVERTENCIA',
      value: 352,
      uncalibrated: true,
      message: 'MONITOR#1 · MQ-7 (promedio): 352 ADC > 340 ADC (lectura sin calibración) — EVENTO SIMULADO',
      dedupKey: 'regla:demo-rule-1',
      status: 'ABIERTA',
      createdAt: now - 3 * 3_600_000,
      lastSeenAt: now - 45 * 60_000,
      acknowledgedAt: null,
      acknowledgedBy: null,
      closedAt: null,
      notificationStatus: 'NO_SOLICITADA',
    },
    {
      id: 'demo-ev-2',
      organizationId: DEMO_ORG.id,
      installationId: 'demo-inst-1',
      deviceId: 'monitor-2',
      ruleId: null,
      type: 'SIN_DATOS',
      telemetryKey: null,
      severity: 'INFO',
      value: null,
      uncalibrated: false,
      message: 'MONITOR#2: sin datos durante 3 h — EVENTO SIMULADO',
      dedupKey: 'demo-nodata-2',
      status: 'CERRADA',
      createdAt: now - 31 * 3_600_000,
      lastSeenAt: now - 28 * 3_600_000,
      acknowledgedAt: now - 29 * 3_600_000,
      acknowledgedBy: 'demo-oper',
      closedAt: now - 28 * 3_600_000,
      notificationStatus: 'NO_SOLICITADA',
    },
  ];
}

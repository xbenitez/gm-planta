/**
 * DATOS DEMOSTRATIVOS — SIMULADOS.
 *
 * Nada de este archivo representa mediciones reales. Se usa únicamente en
 * modo DEMO, donde la interfaz muestra siempre el aviso
 * "MODO DEMOSTRACIÓN — DATOS SIMULADOS".
 *
 * - MONITOR#1 y MONITOR#2 usan claves y unidades ilustrativas (sin calibrar).
 * - MONITOR#3 se muestra pendiente de configuración: sus variables reales
 *   aún no están confirmadas y no se inventan.
 */
import type { AlertEvent, AlertRule, Device, Installation, Organization, Sensor, TelemetryPoint } from '@shared/types';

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

export const DEMO_DEVICES: Device[] = [
  {
    ...base,
    id: 'monitor-1',
    name: 'MONITOR#1',
    description: 'Monitor de monóxido de carbono.',
    hardware: 'NodeMCU ESP8266 · Sensor MQ-7 · Wi-Fi · MQTT',
    thingsboardDeviceId: 'demo',
    expectedReportIntervalMinutes: 45,
    status: 'VINCULADO',
  },
  {
    ...base,
    id: 'monitor-2',
    name: 'MONITOR#2',
    description: 'Monitor ambiental multigás.',
    hardware: 'ESP8266 · ADS1115 (0x49) · MQ-7 / MQ-135 / MQ-4',
    thingsboardDeviceId: 'demo',
    // Pendiente de verificar en el firmware: no se asume una frecuencia.
    expectedReportIntervalMinutes: null,
    status: 'VINCULADO',
  },
  {
    ...base,
    id: 'monitor-3',
    name: 'MONITOR#3',
    description: 'Monitor avanzado de múltiples sensores.',
    hardware: 'ESP8266 · 2 × ADS1115 (0x48, 0x49)',
    thingsboardDeviceId: null,
    expectedReportIntervalMinutes: null,
    status: 'PENDIENTE_VINCULACION',
  },
];

const s = (deviceId: string, order: number, p: Partial<Sensor> & Pick<Sensor, 'telemetryKey' | 'name' | 'unit'>): Sensor => ({
  id: `${deviceId}-${p.telemetryKey}`,
  deviceId,
  organizationId: DEMO_ORG.id,
  variable: '',
  channel: '',
  description: '',
  calibrationStatus: 'SIN_CALIBRAR',
  minDisplay: null,
  maxDisplay: null,
  visible: true,
  order,
  ...p,
});

export const DEMO_SENSORS: Sensor[] = [
  s('monitor-1', 0, {
    telemetryKey: 'demo_co_adc',
    name: 'MQ-7',
    variable: 'Monóxido de carbono (lectura ADC)',
    channel: 'A0',
    unit: 'ADC',
    description: 'Valor analógico sin calibrar. No representa ppm.',
    minDisplay: 0,
    maxDisplay: 1023,
  }),
  s('monitor-2', 0, {
    telemetryKey: 'demo_ain1_v',
    name: 'MQ-7',
    variable: 'Monóxido de carbono (voltaje)',
    channel: 'AIN1',
    unit: 'V',
    description: 'Voltaje del canal AIN1 del ADS1115.',
    minDisplay: 0,
    maxDisplay: 5,
  }),
  s('monitor-2', 1, {
    telemetryKey: 'demo_ain2_v',
    name: 'MQ-135',
    variable: 'Indicador multigás de calidad del aire (voltaje)',
    channel: 'AIN2',
    unit: 'V',
    description: 'Indicador multigás; no identifica CO₂ ni NH₃ específicamente.',
    minDisplay: 0,
    maxDisplay: 5,
  }),
  s('monitor-2', 2, {
    telemetryKey: 'demo_ain3_v',
    name: 'MQ-4',
    variable: 'Metano (voltaje)',
    channel: 'AIN3',
    unit: 'V',
    description: 'Voltaje del canal AIN3 del ADS1115.',
    minDisplay: 0,
    maxDisplay: 5,
  }),
];

/** Parámetros de la señal simulada por clave. */
const SIGNALS: Record<string, { base: number; amp: number; noise: number; stepMin: number; decimals: number }> = {
  demo_co_adc: { base: 310, amp: 45, noise: 12, stepMin: 45, decimals: 0 },
  demo_ain1_v: { base: 1.12, amp: 0.18, noise: 0.04, stepMin: 10, decimals: 3 },
  demo_ain2_v: { base: 1.65, amp: 0.25, noise: 0.05, stepMin: 10, decimals: 3 },
  demo_ain3_v: { base: 0.78, amp: 0.09, noise: 0.03, stepMin: 10, decimals: 3 },
};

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
      telemetryKey: 'demo_co_adc',
      name: 'Regla de ejemplo (demo): lectura ADC elevada',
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
      telemetryKey: 'demo_co_adc',
      severity: 'ADVERTENCIA',
      value: 352,
      uncalibrated: true,
      message: 'MONITOR#1 · MQ-7: 352 ADC > 340 ADC (lectura sin calibración) — EVENTO SIMULADO',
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

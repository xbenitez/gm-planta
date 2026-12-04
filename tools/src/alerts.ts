/**
 * Evaluación de reglas de alerta (tarea programada en GitHub Actions, Admin SDK).
 * Deduplica (una sola alerta abierta por condición) y cierra automáticamente
 * cuando la condición deja de cumplirse.
 *
 * GM_PLANTA no sustituye sistemas certificados de detección de gases.
 * No hay umbrales por defecto: todos los define un administrador.
 */
import type { Firestore } from 'firebase-admin/firestore';
import type { AlertCondition, AlertEvent, AlertRule, Device, Sensor, TelemetryPoint } from '../../shared/types';
import { DEFAULT_STALE_FACTOR } from '../../shared/telemetry';
import { COLLECTIONS, dayKey, readingsToSeries, type Reading } from '../../shared/ingest';

export function compare(condition: Exclude<AlertCondition, 'NO_DATA'>, value: number, threshold: number): boolean {
  switch (condition) {
    case 'GT':
      return value > threshold;
    case 'GTE':
      return value >= threshold;
    case 'LT':
      return value < threshold;
    case 'LTE':
      return value <= threshold;
  }
}

/** Umbral con persistencia: las últimas N lecturas válidas deben cumplir la condición. */
export function evaluateThreshold(rule: Pick<AlertRule, 'condition' | 'threshold' | 'persistenceSamples'>, points: TelemetryPoint[]) {
  if (rule.condition === 'NO_DATA' || rule.threshold === null) return { triggered: false, value: null as number | null, ts: null as number | null };
  const valid = points.filter((p): p is TelemetryPoint & { value: number } => p.value !== null).sort((a, b) => a.ts - b.ts);
  const n = Math.max(1, rule.persistenceSamples);
  if (valid.length < n) return { triggered: false, value: null, ts: null };
  const window = valid.slice(-n);
  const cond = rule.condition;
  const threshold = rule.threshold;
  const last = window[window.length - 1];
  return { triggered: window.every((p) => compare(cond, p.value, threshold)), value: last.value, ts: last.ts };
}

/** Ausencia de datos: sin lecturas en `threshold` minutos o en intervalo × factor. */
export function evaluateNoData(
  rule: Pick<AlertRule, 'threshold'>,
  device: Pick<Device, 'expectedReportIntervalMinutes' | 'staleFactor'>,
  lastTs: number | null,
  now: number,
) {
  const minutes =
    rule.threshold ?? (device.expectedReportIntervalMinutes ? device.expectedReportIntervalMinutes * (device.staleFactor || DEFAULT_STALE_FACTOR) : null);
  if (!minutes) return { triggered: false, evaluable: false };
  if (lastTs === null) return { triggered: true, evaluable: true };
  return { triggered: now - lastTs > minutes * 60_000, evaluable: true };
}

const CONDITION_TEXT: Record<AlertCondition, string> = { GT: '>', GTE: '≥', LT: '<', LTE: '≤', NO_DATA: 'sin datos' };

type Base = Pick<AlertEvent, 'organizationId' | 'installationId' | 'deviceId' | 'ruleId' | 'type' | 'telemetryKey' | 'severity' | 'value' | 'uncalibrated' | 'message'>;

export interface EvaluationSummary {
  rulesEvaluated: number;
  created: number;
  updated: number;
  closed: number;
}

const millis = (v: unknown): number | null => {
  if (typeof v === 'number') return v;
  if (v && typeof (v as { toMillis?: unknown }).toMillis === 'function') return (v as { toMillis(): number }).toMillis();
  return null;
};

async function upsert(db: Firestore, dedupKey: string, triggered: boolean, now: number, base: Base, notifyEmail: boolean) {
  const open = await db
    .collection(COLLECTIONS.alertEvents)
    .where('dedupKey', '==', dedupKey)
    .where('status', 'in', ['ABIERTA', 'CONFIRMADA'])
    .limit(1)
    .get();
  const existing = open.docs[0];
  if (triggered) {
    if (existing) {
      await existing.ref.update({ lastSeenAt: now, value: base.value });
      return 'updated' as const;
    }
    const event: Omit<AlertEvent, 'id'> = {
      ...base,
      dedupKey,
      status: 'ABIERTA',
      createdAt: now,
      lastSeenAt: now,
      acknowledgedAt: null,
      acknowledgedBy: null,
      closedAt: null,
      // Sin proveedor de correo configurado no se simula ningún envío.
      notificationStatus: notifyEmail ? 'PENDIENTE_PROVEEDOR' : 'NO_SOLICITADA',
    };
    await db.collection(COLLECTIONS.alertEvents).add(event);
    return 'created' as const;
  }
  if (existing) {
    await existing.ref.update({ status: 'CERRADA', closedAt: now });
    return 'closed' as const;
  }
  return null;
}

export async function runAlertEvaluation(db: Firestore, now: number): Promise<EvaluationSummary> {
  const summary: EvaluationSummary = { rulesEvaluated: 0, created: 0, updated: 0, closed: 0 };
  const rulesSnap = await db.collection(COLLECTIONS.alertRules).where('enabled', '==', true).get();
  const byDevice = new Map<string, AlertRule[]>();
  for (const d of rulesSnap.docs) {
    const r = { id: d.id, ...d.data() } as AlertRule;
    byDevice.set(r.deviceId, [...(byDevice.get(r.deviceId) ?? []), r]);
  }

  for (const [deviceId, rules] of byDevice) {
    const devRef = db.collection(COLLECTIONS.devices).doc(deviceId);
    const devSnap = await devRef.get();
    if (!devSnap.exists) continue;
    const raw = devSnap.data() as Record<string, unknown>;
    const device = { id: deviceId, ...raw } as Device & { sensors?: Sensor[]; latest?: { ts?: number } };
    if (device.status === 'INACTIVO') continue;

    // Últimas lecturas: hoy y los dos días anteriores (3 lecturas de Firestore como máximo).
    const days = [0, 1, 2].map((i) => dayKey(now - i * 86_400_000));
    const docs = await Promise.all(days.map((d) => devRef.collection(COLLECTIONS.days).doc(d).get()));
    const readings = docs.flatMap((s) => ((s.data()?.readings as Reading[] | undefined) ?? []));
    const series = readingsToSeries(readings, null, now - 3 * 86_400_000, now);
    const lastTs = millis(device.latest?.ts) ?? millis(raw.lastSeenAt);
    const sensors = device.sensors ?? [];

    for (const rule of rules) {
      summary.rulesEvaluated++;
      const dedupKey = `regla:${rule.id}`;
      const common = { organizationId: device.organizationId, installationId: device.installationId, deviceId, ruleId: rule.id, severity: rule.severity };
      let result: 'created' | 'updated' | 'closed' | null;
      if (rule.condition === 'NO_DATA') {
        const pts = rule.telemetryKey ? (series[rule.telemetryKey] ?? []) : [];
        const keyLast = rule.telemetryKey ? (pts.length ? Math.max(...pts.map((p) => p.ts)) : null) : lastTs;
        const r = evaluateNoData(rule, device, keyLast, now);
        if (!r.evaluable) continue;
        result = await upsert(
          db,
          dedupKey,
          r.triggered,
          now,
          { ...common, type: 'SIN_DATOS', telemetryKey: rule.telemetryKey, value: null, uncalibrated: false, message: `${device.name}: sin datos recientes (${rule.name}).` },
          rule.notifyEmail,
        );
      } else {
        const r = evaluateThreshold(rule, rule.telemetryKey ? (series[rule.telemetryKey] ?? []) : []);
        const sensor = sensors.find((s) => s.telemetryKey === rule.telemetryKey);
        const uncalibrated = sensor ? sensor.calibrationStatus !== 'CALIBRADO' : true;
        const unit = sensor?.unit ? ` ${sensor.unit}` : '';
        const label = sensor?.name ?? rule.telemetryKey;
        result = await upsert(
          db,
          dedupKey,
          r.triggered,
          now,
          {
            ...common,
            type: 'UMBRAL',
            telemetryKey: rule.telemetryKey,
            value: r.value,
            uncalibrated,
            message:
              `${device.name} · ${label}: ${r.value ?? '—'}${unit} ${CONDITION_TEXT[rule.condition]} ${rule.threshold}${unit}` +
              (uncalibrated ? ' (lectura sin calibración)' : ''),
          },
          rule.notifyEmail,
        );
      }
      if (result) summary[result]++;
    }
  }
  return summary;
}

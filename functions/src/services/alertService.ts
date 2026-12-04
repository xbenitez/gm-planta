/**
 * alertService: evaluación de reglas en el servidor (tarea programada),
 * con deduplicación (una sola alerta abierta por condición) y cierre
 * automático cuando la condición deja de cumplirse.
 *
 * Importante: GM_PLANTA no sustituye sistemas certificados de detección de gases.
 * No se establecen umbrales por defecto; todos los define un administrador.
 */
import type { DataStore } from '../repositories/dataStore';
import type { ThingsboardService } from './thingsboardService';
import type { Notifier } from './notificationService';
import type { AlertCondition, AlertEvent, AlertRule, Device, Sensor, TelemetryPoint } from '../shared/types';
import { DEFAULT_STALE_FACTOR } from '../shared/telemetry';
import { AppError } from '../utils/errors';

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

/**
 * Regla por umbral con persistencia: las últimas N lecturas válidas
 * deben cumplir la condición.
 */
export function evaluateThreshold(rule: Pick<AlertRule, 'condition' | 'threshold' | 'persistenceSamples'>, points: TelemetryPoint[]) {
  if (rule.condition === 'NO_DATA' || rule.threshold === null) return { triggered: false, value: null, ts: null };
  const valid = points.filter((p): p is TelemetryPoint & { value: number } => p.value !== null).sort((a, b) => a.ts - b.ts);
  const n = Math.max(1, rule.persistenceSamples);
  if (valid.length < n) return { triggered: false, value: null, ts: null };
  const window = valid.slice(-n);
  const cond = rule.condition;
  const threshold = rule.threshold;
  const triggered = window.every((p) => compare(cond, p.value, threshold));
  const last = window[window.length - 1];
  return { triggered, value: last.value, ts: last.ts };
}

/** Ausencia de datos: sin lecturas en `threshold` minutos o en intervalo × factor. */
export function evaluateNoData(rule: Pick<AlertRule, 'threshold'>, device: Pick<Device, 'expectedReportIntervalMinutes' | 'staleFactor'>, lastTs: number | null, now: number) {
  const minutes =
    rule.threshold ?? (device.expectedReportIntervalMinutes ? device.expectedReportIntervalMinutes * (device.staleFactor || DEFAULT_STALE_FACTOR) : null);
  if (!minutes) return { triggered: false, evaluable: false };
  if (lastTs === null) return { triggered: true, evaluable: true };
  return { triggered: now - lastTs > minutes * 60_000, evaluable: true };
}

const CONDITION_TEXT: Record<AlertCondition, string> = { GT: '>', GTE: '≥', LT: '<', LTE: '≤', NO_DATA: 'sin datos' };

export interface UpsertResult {
  action: 'CREADA' | 'ACTUALIZADA' | 'CERRADA' | 'SIN_CAMBIO';
  event: AlertEvent | null;
}

/** Crea o actualiza (deduplica) o cierra el evento asociado a una condición. */
export async function upsertAlertState(
  store: DataStore,
  params: {
    dedupKey: string;
    triggered: boolean;
    now: number;
    base: Omit<AlertEvent, 'id' | 'dedupKey' | 'status' | 'createdAt' | 'lastSeenAt' | 'acknowledgedAt' | 'acknowledgedBy' | 'closedAt' | 'notificationStatus'>;
    notify?: { notifier: Notifier; recipients: string[]; requested: boolean };
  },
): Promise<UpsertResult> {
  const open = await store.findOpenAlertByDedupKey(params.dedupKey);
  if (params.triggered) {
    if (open) {
      const ev = await store.updateAlertEvent(open.id, { lastSeenAt: params.now, value: params.base.value });
      return { action: 'ACTUALIZADA', event: ev };
    }
    const event = await store.createAlertEvent({
      ...params.base,
      dedupKey: params.dedupKey,
      status: 'ABIERTA',
      createdAt: params.now,
      lastSeenAt: params.now,
      acknowledgedAt: null,
      acknowledgedBy: null,
      closedAt: null,
      notificationStatus: params.notify?.requested ? 'PENDIENTE_PROVEEDOR' : 'NO_SOLICITADA',
    });
    if (params.notify?.requested && params.notify.notifier.configured && params.notify.recipients.length) {
      const res = await params.notify.notifier.notifyAlert(event, params.notify.recipients);
      const updated = await store.updateAlertEvent(event.id, { notificationStatus: res.status });
      return { action: 'CREADA', event: updated };
    }
    return { action: 'CREADA', event };
  }
  if (open) {
    const ev = await store.updateAlertEvent(open.id, { status: 'CERRADA', closedAt: params.now });
    return { action: 'CERRADA', event: ev };
  }
  return { action: 'SIN_CAMBIO', event: null };
}

export interface EvaluationSummary {
  rulesEvaluated: number;
  created: number;
  updated: number;
  closed: number;
  integrationErrors: number;
}

/**
 * Evalúa todas las reglas habilitadas. Se ejecuta desde una tarea programada
 * en el servidor (no depende del navegador).
 */
export async function runAlertEvaluation(
  store: DataStore,
  tb: ThingsboardService,
  now: number,
  notifier: Notifier,
  recipientsFor: (organizationId: string) => Promise<string[]> = async () => [],
): Promise<EvaluationSummary> {
  const summary: EvaluationSummary = { rulesEvaluated: 0, created: 0, updated: 0, closed: 0, integrationErrors: 0 };
  const rules = await store.listAlertRules({ enabledOnly: true });
  const byDevice = new Map<string, AlertRule[]>();
  for (const r of rules) byDevice.set(r.deviceId, [...(byDevice.get(r.deviceId) ?? []), r]);

  const tally = (r: UpsertResult) => {
    if (r.action === 'CREADA') summary.created++;
    if (r.action === 'ACTUALIZADA') summary.updated++;
    if (r.action === 'CERRADA') summary.closed++;
  };

  for (const [deviceId, deviceRules] of byDevice) {
    const device = await store.getDevice(deviceId);
    if (!device || !device.thingsboardDeviceId || device.status === 'INACTIVO') continue;
    const sensors: Sensor[] = await store.listSensors([deviceId]);
    const keys = [...new Set(deviceRules.map((r) => r.telemetryKey).filter((k): k is string => !!k))];
    const allKeys = keys.length ? keys : sensors.map((s) => s.telemetryKey);
    const maxPersistence = Math.max(1, ...deviceRules.map((r) => r.persistenceSamples));

    let series: Record<string, TelemetryPoint[]> = {};
    const integrationKey = `integracion:${deviceId}`;
    try {
      if (allKeys.length) {
        series = await tb.getHistory(device.thingsboardDeviceId, {
          keys: allKeys,
          startTs: now - 7 * 86_400_000,
          endTs: now,
          limit: maxPersistence,
          orderBy: 'DESC',
          agg: 'NONE',
        });
      }
      tally(
        await upsertAlertState(store, {
          dedupKey: integrationKey,
          triggered: false,
          now,
          base: baseEvent(device, null, 'INTEGRACION', null, 'ADVERTENCIA', null, false, ''),
        }),
      );
    } catch (err) {
      summary.integrationErrors++;
      const msg = err instanceof AppError ? err.message : 'Error al consultar ThingsBoard.';
      tally(
        await upsertAlertState(store, {
          dedupKey: integrationKey,
          triggered: true,
          now,
          base: baseEvent(device, null, 'INTEGRACION', null, 'ADVERTENCIA', null, false, `Error de integración: ${msg}`),
        }),
      );
      continue;
    }

    const lastTsAll = Object.values(series)
      .flat()
      .map((p) => p.ts)
      .reduce<number | null>((m, t) => (m === null || t > m ? t : m), null);

    for (const rule of deviceRules) {
      summary.rulesEvaluated++;
      const dedupKey = `regla:${rule.id}`;
      const recipients = rule.notifyEmail ? await recipientsFor(rule.organizationId) : [];
      const notify = { notifier, recipients, requested: rule.notifyEmail };
      if (rule.condition === 'NO_DATA') {
        const pts = rule.telemetryKey ? (series[rule.telemetryKey] ?? []) : [];
        const lastTs = rule.telemetryKey ? (pts.length ? Math.max(...pts.map((p) => p.ts)) : null) : lastTsAll;
        const r = evaluateNoData(rule, device, lastTs, now);
        if (!r.evaluable) continue;
        tally(
          await upsertAlertState(store, {
            dedupKey,
            triggered: r.triggered,
            now,
            notify,
            base: baseEvent(device, rule.id, 'SIN_DATOS', rule.telemetryKey, rule.severity, null, false, `${device.name}: sin datos recientes (${rule.name}).`),
          }),
        );
        continue;
      }
      const pts = rule.telemetryKey ? (series[rule.telemetryKey] ?? []) : [];
      const r = evaluateThreshold(rule, pts);
      const sensor = sensors.find((s) => s.telemetryKey === rule.telemetryKey);
      const uncalibrated = sensor ? sensor.calibrationStatus !== 'CALIBRADO' : true;
      const unit = sensor?.unit ? ` ${sensor.unit}` : '';
      const label = sensor?.name ?? rule.telemetryKey;
      tally(
        await upsertAlertState(store, {
          dedupKey,
          triggered: r.triggered,
          now,
          notify,
          base: baseEvent(
            device,
            rule.id,
            'UMBRAL',
            rule.telemetryKey,
            rule.severity,
            r.value,
            uncalibrated,
            `${device.name} · ${label}: ${r.value ?? '—'}${unit} ${CONDITION_TEXT[rule.condition]} ${rule.threshold}${unit}` +
              (uncalibrated ? ' (lectura sin calibración)' : ''),
          ),
        }),
      );
    }
  }
  return summary;
}

function baseEvent(
  device: Device,
  ruleId: string | null,
  type: AlertEvent['type'],
  telemetryKey: string | null,
  severity: AlertEvent['severity'],
  value: number | null,
  uncalibrated: boolean,
  message: string,
) {
  return {
    organizationId: device.organizationId,
    installationId: device.installationId,
    deviceId: device.id,
    ruleId,
    type,
    telemetryKey,
    severity,
    value,
    uncalibrated,
    message,
  };
}

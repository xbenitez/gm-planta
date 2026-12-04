/**
 * telemetryService: combina la configuración de GM_PLANTA (Firestore)
 * con la telemetría de ThingsBoard, y calcula estados y estadísticas.
 * No inventa datos: si ThingsBoard falla, se devuelve el error real.
 */
import type { DataStore } from '../repositories/dataStore';
import type { ThingsboardService } from './thingsboardService';
import type { AppConfig } from '../config/env';
import type {
  Device,
  DeviceOverview,
  DeviceWithSensors,
  HistoryResponse,
  TbAggregation,
} from '../shared/types';
import { chooseAggregation, computeFreshness, computeStats } from '../shared/telemetry';
import { AppError, Errors } from '../utils/errors';

export async function attachSensors(store: DataStore, devices: Device[]): Promise<DeviceWithSensors[]> {
  if (devices.length === 0) return [];
  const [sensors, installations, organizations] = await Promise.all([
    store.listSensors(devices.map((d) => d.id)),
    store.listInstallations([...new Set(devices.map((d) => d.organizationId))]),
    store.listOrganizations([...new Set(devices.map((d) => d.organizationId))]),
  ]);
  return devices.map((d) => ({
    ...d,
    sensors: sensors.filter((s) => s.deviceId === d.id),
    installationName: installations.find((i) => i.id === d.installationId)?.name ?? '—',
    organizationName: organizations.find((o) => o.id === d.organizationId)?.name ?? '—',
  }));
}

export function visibleKeys(device: DeviceWithSensors): string[] {
  return device.sensors.filter((s) => s.visible).map((s) => s.telemetryKey);
}

export async function getDeviceOverview(tb: ThingsboardService, device: DeviceWithSensors, now: number): Promise<DeviceOverview> {
  const linked = !!device.thingsboardDeviceId && device.status !== 'INACTIVO';
  const keys = visibleKeys(device);
  if (!linked || keys.length === 0) {
    return {
      device,
      latest: [],
      lastTs: null,
      freshness: linked ? 'SIN_MEDICIONES' : 'NO_CONFIGURADO',
      error: linked ? 'No hay variables configuradas para este dispositivo.' : null,
    };
  }
  try {
    if (!tb.configured) throw Errors.integrationNotConfigured();
    const latest = await tb.getLatest(device.thingsboardDeviceId as string, keys);
    const tsList = latest.map((l) => l.ts).filter((t): t is number => t !== null);
    const lastTs = tsList.length ? Math.max(...tsList) : null;
    return {
      device,
      latest,
      lastTs,
      freshness: computeFreshness({
        linked,
        lastTs,
        expectedIntervalMinutes: device.expectedReportIntervalMinutes,
        staleFactor: device.staleFactor,
        now,
      }),
      error: null,
    };
  } catch (err) {
    return {
      device,
      latest: [],
      lastTs: null,
      freshness: 'ERROR_CONSULTA',
      error: err instanceof AppError ? err.message : 'Error al consultar la telemetría.',
    };
  }
}

export async function getDeviceHistory(
  tb: ThingsboardService,
  device: DeviceWithSensors,
  q: { keys: string[]; startTs: number; endTs: number; agg: TbAggregation | 'AUTO'; interval?: number; limit?: number },
  config: AppConfig,
  now: number,
): Promise<HistoryResponse> {
  if (!device.thingsboardDeviceId) throw Errors.deviceNotLinked();
  if (!tb.configured) throw Errors.integrationNotConfigured();
  const allowed = new Set(device.sensors.map((s) => s.telemetryKey));
  const keys = q.keys.filter((k) => allowed.has(k));
  if (keys.length === 0) throw Errors.badRequest('Las variables solicitadas no están configuradas en este dispositivo.');
  const endTs = Math.min(q.endTs, now + 60_000);
  if (endTs - q.startTs > config.maxHistoryDays * 86_400_000) {
    throw Errors.badRequest(`El rango máximo de consulta es de ${config.maxHistoryDays} días.`);
  }
  let agg: TbAggregation;
  let interval: number | null;
  if (q.agg === 'AUTO') {
    ({ agg, interval } = chooseAggregation(q.startTs, endTs));
  } else {
    agg = q.agg;
    interval = agg === 'NONE' ? null : (q.interval ?? chooseAggregation(q.startTs, endTs).interval ?? 3_600_000);
  }
  if (interval !== null && (endTs - q.startTs) / interval > config.maxHistoryPoints) {
    throw Errors.badRequest('El intervalo de agregación genera demasiados puntos. Aumente el intervalo.');
  }
  const limit = Math.min(q.limit ?? config.maxHistoryPoints, config.maxHistoryPoints);
  const series = await tb.getHistory(device.thingsboardDeviceId, { keys, startTs: q.startTs, endTs, agg, interval, limit, orderBy: 'ASC' });
  const stats = Object.fromEntries(Object.entries(series).map(([k, pts]) => [k, computeStats(pts)]));
  return { deviceId: device.id, startTs: q.startTs, endTs, agg, interval, series, stats };
}

/**
 * Reportes automáticos generados en el servidor (no dependen del navegador).
 * Se invoca desde una función programada (index.ts → dailyReports).
 */
import type { DataStore } from '../repositories/dataStore';
import type { ThingsboardService } from '../services/thingsboardService';
import type { AppConfig } from '../config/env';
import { attachSensors } from '../services/telemetryService';
import { buildReportSummary } from '../services/reportService';

export async function generateScheduledReports(
  store: DataStore,
  tb: ThingsboardService,
  config: AppConfig,
  now: number,
  periodMs: number,
): Promise<{ generated: number; failed: number }> {
  const installations = (await store.listInstallations()).filter((i) => i.status === 'ACTIVO');
  let generated = 0;
  let failed = 0;
  for (const inst of installations) {
    const devices = await attachSensors(store, await store.listDevices({ organizationIds: [inst.organizationId], installationId: inst.id }));
    const linked = devices.filter((d) => d.thingsboardDeviceId && d.sensors.length);
    if (!linked.length) continue;
    const periodStart = now - periodMs;
    const { summary, errors } = await buildReportSummary(tb, linked, periodStart, now, config, now);
    await store.createReport({
      organizationId: inst.organizationId,
      installationId: inst.id,
      deviceId: null,
      periodStart,
      periodEnd: now,
      generatedAt: now,
      generatedBy: 'sistema',
      status: summary.length ? 'GENERADO' : 'ERROR',
      format: 'JSON',
      summary,
    });
    if (summary.length) generated++;
    else failed++;
    if (errors.length) await store.appendAudit({ actorId: 'sistema', organizationId: inst.organizationId, action: 'REPORTE_AUTOMATICO_CON_ERRORES', target: inst.id, details: { errors }, timestamp: now });
  }
  return { generated, failed };
}

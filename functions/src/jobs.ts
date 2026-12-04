/**
 * Tareas programadas para el plan gratuito (se ejecutan con GitHub Actions):
 *   node lib/jobs.js alerts   → evalúa reglas de alerta
 *   node lib/jobs.js daily    → reporte de las últimas 24 h
 *   node lib/jobs.js weekly   → reporte de los últimos 7 días
 */
import { initAdminFromEnv } from './firebaseAdmin';
import { buildDeps } from './config/deps';
import { runAlertEvaluation } from './services/alertService';
import { generateScheduledReports } from './scheduled/reports';

async function main() {
  const job = process.argv[2];
  if (!['alerts', 'daily', 'weekly'].includes(job)) throw new Error('Uso: node lib/jobs.js alerts|daily|weekly');
  initAdminFromEnv();
  const d = buildDeps({ thingsboardApiKey: process.env.THINGSBOARD_API_KEY, logger: { error: console.error } });
  if (!d.tb.configured) {
    console.log('Integración ThingsBoard no configurada; no se ejecuta la tarea.');
    return;
  }
  if (job === 'alerts') console.log('Alertas:', await runAlertEvaluation(d.store, d.tb, d.now(), d.notifier));
  if (job === 'daily') console.log('Reporte diario:', await generateScheduledReports(d.store, d.tb, d.config, d.now(), 86_400_000));
  if (job === 'weekly') console.log('Reporte semanal:', await generateScheduledReports(d.store, d.tb, d.config, d.now(), 7 * 86_400_000));
}

main().catch((e) => {
  console.error('Error en la tarea:', (e as Error).message);
  process.exit(1);
});

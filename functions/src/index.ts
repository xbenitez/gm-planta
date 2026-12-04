/**
 * Punto de entrada de Firebase Cloud Functions (2.ª generación).
 *
 * - `api`: Express servido en /api/** mediante rewrite de Firebase Hosting.
 * - `evaluateAlerts`: tarea programada que evalúa reglas de alerta en el servidor.
 *
 * THINGSBOARD_API_KEY se lee desde Secret Manager (defineSecret).
 * Alternativa JWT: THINGSBOARD_USERNAME / THINGSBOARD_PASSWORD como secretos.
 */
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret } from 'firebase-functions/params';
import * as logger from 'firebase-functions/logger';
import { createApp } from './app';
import { loadConfig } from './config/env';
import { FirestoreStore } from './repositories/firestoreStore';
import { FirebaseIdentityProvider } from './services/identityProvider';
import { ThingsboardService, type TbAuth } from './services/thingsboardService';
import { NotConfiguredNotifier } from './services/notificationService';
import { runAlertEvaluation } from './services/alertService';
import type { AppDeps } from './routes/deps';
import { generateScheduledReports } from './scheduled/reports';

initializeApp();

const THINGSBOARD_API_KEY = defineSecret('THINGSBOARD_API_KEY');

const REGION = process.env.FUNCTIONS_REGION || 'us-central1';

function tbAuth(): TbAuth {
  let apiKey = '';
  try {
    apiKey = THINGSBOARD_API_KEY.value();
  } catch {
    apiKey = '';
  }
  if (apiKey && apiKey !== 'PENDIENTE') return { kind: 'apiKey', apiKey };
  // Alternativa JWT (solo si se configuran como secretos/variables del servidor).
  const username = process.env.THINGSBOARD_USERNAME;
  const password = process.env.THINGSBOARD_PASSWORD;
  if (username && password) return { kind: 'jwt', username, password };
  return { kind: 'none' };
}

let cached: AppDeps | null = null;
function deps(): AppDeps {
  if (cached) return cached;
  const config = loadConfig();
  cached = {
    config,
    store: new FirestoreStore(getFirestore()),
    identity: new FirebaseIdentityProvider(getAuth()),
    tb: new ThingsboardService({
      baseUrl: config.thingsboardUrl,
      auth: tbAuth(),
      timeoutMs: config.tbTimeoutMs,
      maxRetries: config.tbMaxRetries,
      latestCacheTtlMs: config.latestCacheTtlMs,
    }),
    notifier: new NotConfiguredNotifier(),
    now: Date.now,
    logger,
  };
  return cached;
}

let app: ReturnType<typeof createApp> | null = null;

export const api = onRequest(
  { region: REGION, secrets: [THINGSBOARD_API_KEY], memory: '256MiB', timeoutSeconds: 60, maxInstances: 10 },
  (req, res) => {
    if (!app) app = createApp(deps());
    return app(req, res);
  },
);

export const evaluateAlerts = onSchedule(
  { schedule: 'every 15 minutes', timeZone: 'America/Guayaquil', region: REGION, secrets: [THINGSBOARD_API_KEY], timeoutSeconds: 300 },
  async () => {
    const d = deps();
    if (!d.tb.configured) {
      logger.warn('evaluateAlerts: integración ThingsBoard no configurada; se omite la evaluación.');
      return;
    }
    const summary = await runAlertEvaluation(d.store, d.tb, d.now(), d.notifier);
    logger.info('evaluateAlerts: resumen', summary);
  },
);

/** Reporte diario automático (06:00 hora de Ecuador) de las últimas 24 h por instalación. */
export const dailyReports = onSchedule(
  { schedule: '0 6 * * *', timeZone: 'America/Guayaquil', region: REGION, secrets: [THINGSBOARD_API_KEY], timeoutSeconds: 540 },
  async () => {
    const d = deps();
    if (!d.tb.configured) {
      logger.warn('dailyReports: integración ThingsBoard no configurada; se omite.');
      return;
    }
    const r = await generateScheduledReports(d.store, d.tb, d.config, d.now(), 86_400_000);
    logger.info('dailyReports: resumen', r);
  },
);

/** Reporte semanal automático (lunes 06:30 hora de Ecuador) de los últimos 7 días. */
export const weeklyReports = onSchedule(
  { schedule: '30 6 * * 1', timeZone: 'America/Guayaquil', region: REGION, secrets: [THINGSBOARD_API_KEY], timeoutSeconds: 540 },
  async () => {
    const d = deps();
    if (!d.tb.configured) return;
    const r = await generateScheduledReports(d.store, d.tb, d.config, d.now(), 7 * 86_400_000);
    logger.info('weeklyReports: resumen', r);
  },
);

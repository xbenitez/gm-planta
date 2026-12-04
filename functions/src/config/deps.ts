/**
 * Construcción de dependencias de producción (Firestore + Firebase Auth + ThingsBoard).
 * Se usa tanto en Cloud Functions (plan Blaze) como en el servidor Node
 * independiente (server.ts) y en las tareas programadas (jobs.ts) del plan gratuito.
 */
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { loadConfig } from './env';
import { FirestoreStore } from '../repositories/firestoreStore';
import { FirebaseIdentityProvider } from '../services/identityProvider';
import { ThingsboardService, type TbAuth } from '../services/thingsboardService';
import { NotConfiguredNotifier } from '../services/notificationService';
import type { AppDeps } from '../routes/deps';

export function tbAuthFrom(apiKey: string | undefined, env: NodeJS.ProcessEnv = process.env): TbAuth {
  if (apiKey && apiKey !== 'PENDIENTE') return { kind: 'apiKey', apiKey };
  // Alternativa JWT (solo si se configuran como secretos del servidor).
  if (env.THINGSBOARD_USERNAME && env.THINGSBOARD_PASSWORD) {
    return { kind: 'jwt', username: env.THINGSBOARD_USERNAME, password: env.THINGSBOARD_PASSWORD };
  }
  return { kind: 'none' };
}

export function buildDeps(opts: { thingsboardApiKey: string | undefined; logger: NonNullable<AppDeps['logger']> }): AppDeps {
  const config = loadConfig();
  return {
    config,
    store: new FirestoreStore(getFirestore()),
    identity: new FirebaseIdentityProvider(getAuth()),
    tb: new ThingsboardService({
      baseUrl: config.thingsboardUrl,
      auth: tbAuthFrom(opts.thingsboardApiKey),
      timeoutMs: config.tbTimeoutMs,
      maxRetries: config.tbMaxRetries,
      latestCacheTtlMs: config.latestCacheTtlMs,
    }),
    notifier: new NotConfiguredNotifier(),
    now: Date.now,
    logger: opts.logger,
  };
}

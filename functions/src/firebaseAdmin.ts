/**
 * Inicialización del Admin SDK fuera de Cloud Functions.
 * Credencial: variable FIREBASE_SERVICE_ACCOUNT (JSON de la cuenta de servicio)
 * o Application Default Credentials. Con emuladores no se necesita credencial.
 */
import { cert, getApps, initializeApp, applicationDefault } from 'firebase-admin/app';

export function initAdminFromEnv(env: NodeJS.ProcessEnv = process.env): void {
  if (getApps().length) return;
  const projectId = env.FIREBASE_PROJECT_ID || env.GCLOUD_PROJECT;
  if (env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST) {
    initializeApp({ projectId: projectId || 'demo-gm-planta' });
    return;
  }
  const raw = env.FIREBASE_SERVICE_ACCOUNT;
  if (raw) {
    let sa: { project_id?: string; client_email?: string; private_key?: string };
    try {
      sa = JSON.parse(raw);
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT no contiene un JSON válido.');
    }
    initializeApp({ credential: cert(sa as Parameters<typeof cert>[0]), projectId: projectId || sa.project_id });
    return;
  }
  initializeApp({ credential: applicationDefault(), projectId });
}

/**
 * Tareas programadas del plan gratuito (las ejecuta GitHub Actions):
 *   npm run job -- alerts   → evalúa las reglas de alerta
 * Credenciales: FIREBASE_SERVICE_ACCOUNT (secreto de GitHub) y FIREBASE_PROJECT_ID.
 */
import { getFirestore } from 'firebase-admin/firestore';
import { initAdminFromEnv } from './admin';
import { runAlertEvaluation } from './alerts';

async function main() {
  const job = process.argv[2];
  if (job !== 'alerts') throw new Error('Uso: npm run job -- alerts');
  initAdminFromEnv();
  const summary = await runAlertEvaluation(getFirestore(), Date.now());
  console.log('Evaluación de alertas:', JSON.stringify(summary));
}

main().catch((e) => {
  console.error('Error en la tarea:', (e as Error).message);
  process.exit(1);
});

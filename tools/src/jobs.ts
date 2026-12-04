/**
 * Tareas programadas del plan gratuito (las ejecuta GitHub Actions):
 *   npm run job -- alerts   → evalúa las reglas de alerta (y avanza los datos ficticios DEMO si existen)
 * Credenciales: FIREBASE_SERVICE_ACCOUNT (secreto de GitHub) y FIREBASE_PROJECT_ID.
 */
import { getFirestore } from 'firebase-admin/firestore';
import { initAdminFromEnv } from './admin';
import { runAlertEvaluation } from './alerts';
import { tickDemo } from './demo';

async function main() {
  const job = process.argv[2];
  if (job !== 'alerts') throw new Error('Uso: npm run job -- alerts');
  initAdminFromEnv();
  // Si hay datos ficticios cargados (organización DEMO), añade su lectura simulada antes de evaluar.
  const demo = await tickDemo(getFirestore(), Date.now());
  if (demo) console.log(`Lecturas ficticias DEMO añadidas: ${demo}`);
  const summary = await runAlertEvaluation(getFirestore(), Date.now());
  console.log('Evaluación de alertas:', JSON.stringify(summary));
}

main().catch((e) => {
  console.error('Error en la tarea:', (e as Error).message);
  process.exit(1);
});

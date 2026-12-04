/**
 * Datos FICTICIOS de revisión (ver src/demo.ts).
 *   npm run demo -- cargar [--users-base-email correo@dominio] [--password X (solo emuladores)]
 *   npm run demo -- borrar
 * Con GitHub Actions: Actions → "Datos ficticios (DEMO)" → Run workflow.
 */
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { initAdminFromEnv } from './admin';
import { purgeDemo, seedDemo } from './demo';

const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

async function main() {
  const action = process.argv[2];
  initAdminFromEnv();
  const db = getFirestore();
  const auth = getAuth();
  if (action === 'cargar') {
    const password = arg('password');
    if (password && !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('--password solo se permite con emuladores.');
    const log = await seedDemo(db, auth, { usersBaseEmail: arg('users-base-email') || null, password });
    for (const l of log) console.log('✓', l);
    console.log('Datos ficticios cargados. Organización: "DEMO · Datos ficticios". Para borrarlos: acción "borrar".');
  } else if (action === 'borrar') {
    const counts = await purgeDemo(db, auth);
    console.log('Datos ficticios borrados:', JSON.stringify(counts));
  } else {
    throw new Error('Uso: npm run demo -- cargar|borrar');
  }
}

main().catch((e) => {
  console.error('Error:', (e as Error).message);
  process.exit(1);
});

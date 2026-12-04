/**
 * Alta inicial de GM_PLANTA en Firestore (idempotente).
 *
 * Crea una organización, una instalación y MONITOR#1/2/3 con las variables de su firmware,
 * SIN credenciales (se generan desde la plataforma: Administración → Dispositivos).
 * Con --superadmin-email crea o promueve al superadministrador (el correo no se guarda en el repositorio).
 *
 * Uso:
 *   FIREBASE_SERVICE_ACCOUNT="$(cat cuenta.json)" npm run seed -- --project gmplanta --superadmin-email persona@correo.com
 *   (o con `gcloud auth application-default login` en lugar de FIREBASE_SERVICE_ACCOUNT)
 * Con emuladores:
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 npm run seed -- --project demo-gm-planta --superadmin-email admin@local.test
 */
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { initAdminFromEnv } from './admin';
import { DEVICE_CATALOG } from '../../shared/catalog';
import { COLLECTIONS } from '../../shared/ingest';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const projectId = arg('project') ?? process.env.FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error('Indique --project <id-proyecto>.');
  initAdminFromEnv({ ...process.env, FIREBASE_PROJECT_ID: projectId });
  const db = getFirestore();
  const now = Date.now();

  const orgId = 'org-inicial';
  const instId = 'inst-principal';
  await db.collection(COLLECTIONS.organizations).doc(orgId).set(
    { name: arg('org') ?? 'GM Planta', status: 'ACTIVO', createdAt: now },
    { merge: true },
  );
  await db.collection(COLLECTIONS.installations).doc(instId).set(
    {
      organizationId: orgId,
      name: arg('installation') ?? 'Planta principal',
      location: '',
      description: 'Instalación inicial. Edite sus datos desde Administración.',
      status: 'ACTIVO',
      createdAt: now,
    },
    { merge: true },
  );

  for (const d of DEVICE_CATALOG) {
    const ref = db.collection(COLLECTIONS.devices).doc(d.id);
    if ((await ref.get()).exists) {
      console.log(`· ${d.name} ya existe; no se modifica.`);
      continue;
    }
    const { id, sensors, ...rest } = d;
    await ref.set({
      ...rest,
      organizationId: orgId,
      installationId: instId,
      credentialId: null,
      authUid: null,
      status: 'PENDIENTE_VINCULACION',
      staleFactor: 2,
      lastSeenAt: null,
      attributes: {},
      sensors: sensors.map((s, i) => ({ ...s, id: `${id}-${s.telemetryKey}`, deviceId: id, organizationId: orgId, order: i })),
      createdAt: now,
      updatedAt: now,
    });
    console.log(`✓ ${d.name} creado (genere su credencial en Administración → Dispositivos).`);
  }

  const email = arg('superadmin-email')?.trim();
  if (email && email !== '--no-link') {
    const auth = getAuth();
    let uid: string;
    let created = false;
    try {
      uid = (await auth.getUserByEmail(email)).uid;
    } catch {
      uid = (await auth.createUser({ email, displayName: 'Superadministrador' })).uid;
      created = true;
    }
    await db.collection(COLLECTIONS.users).doc(uid).set(
      { email: email.toLowerCase(), displayName: 'Superadministrador', globalRole: 'SUPERADMIN', active: true, createdAt: now },
      { merge: true },
    );
    console.log('✓ Superadministrador configurado.');
    if (created && process.argv.includes('--no-link')) {
      console.log('  Defina la contraseña con "¿Olvidó su contraseña?" en la pantalla de inicio de sesión.');
    } else if (created) {
      console.log('  Enlace para definir la contraseña (no lo comparta):');
      console.log(`  ${await auth.generatePasswordResetLink(email)}`);
    }
  }
  await db.collection(COLLECTIONS.auditLogs).add({ actorId: 'seed', organizationId: orgId, action: 'SEED_EJECUTADO', target: null, details: {}, timestamp: now });
  console.log('Seed completado.');
}

main().catch((e) => {
  console.error('Error en el seed:', (e as Error).message);
  process.exit(1);
});

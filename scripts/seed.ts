/**
 * Seed inicial de GM_PLANTA en Firestore (idempotente).
 *
 * Crea:
 *  - Una organización y una instalación iniciales (nombres editables luego desde Administración).
 *  - Tres dispositivos PENDIENTES DE VINCULACIÓN: MONITOR#1, MONITOR#2, MONITOR#3.
 *    No se colocan identificadores de ThingsBoard ficticios ni variables no confirmadas.
 *  - (Opcional) Un SUPERADMIN a partir de un correo.
 *
 * Uso (requiere credenciales de administrador de Google Cloud, p. ej. `gcloud auth application-default login`):
 *   npm run seed -- --project <id-proyecto> [--superadmin-email persona@empresa.com] [--org "Nombre cliente"] [--installation "Planta principal"]
 *
 * Con emuladores:
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 npm run seed -- --project demo-gm-planta --superadmin-email admin@local.test
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const projectId = arg('project') ?? process.env.GCLOUD_PROJECT;
  if (!projectId) throw new Error('Indique --project <id-proyecto>.');
  const emulated = !!process.env.FIRESTORE_EMULATOR_HOST;
  initializeApp(emulated ? { projectId } : { projectId, credential: applicationDefault() });
  const db = getFirestore();
  const now = Date.now();

  const orgId = 'org-inicial';
  const instId = 'inst-principal';
  await db.collection('organizations').doc(orgId).set(
    { name: arg('org') ?? 'Cliente inicial (pendiente de confirmar)', status: 'ACTIVO', createdAt: now },
    { merge: true },
  );
  await db.collection('installations').doc(instId).set(
    {
      organizationId: orgId,
      name: arg('installation') ?? 'Planta principal (pendiente de confirmar)',
      location: '',
      description: 'Instalación inicial creada por el seed. Edite sus datos desde Administración.',
      status: 'ACTIVO',
      createdAt: now,
    },
    { merge: true },
  );

  const devices = [
    {
      id: 'monitor-1',
      name: 'MONITOR#1',
      description: 'Monitor de monóxido de carbono.',
      hardware: 'NodeMCU ESP8266 · Sensor MQ-7 · Wi-Fi · MQTT',
      // Confirmado: una lectura al iniciar y luego cada 45 minutos.
      expectedReportIntervalMinutes: 45,
    },
    {
      id: 'monitor-2',
      name: 'MONITOR#2',
      description: 'Monitor ambiental multigás (MQ-7 en AIN1, MQ-135 en AIN2, MQ-4 en AIN3).',
      hardware: 'ESP8266 · ADS1115 (I2C 0x49)',
      expectedReportIntervalMinutes: null, // Pendiente de verificar en el firmware.
    },
    {
      id: 'monitor-3',
      name: 'MONITOR#3',
      description: 'Monitor avanzado de múltiples sensores. Variables por confirmar desde ThingsBoard.',
      hardware: 'ESP8266 · 2 × ADS1115 (I2C 0x48 y 0x49)',
      expectedReportIntervalMinutes: null, // Pendiente de verificar en el firmware.
    },
  ];

  for (const d of devices) {
    const ref = db.collection('devices').doc(d.id);
    const snap = await ref.get();
    if (snap.exists) {
      console.log(`· ${d.name} ya existe; no se sobrescribe su vinculación.`);
      continue;
    }
    const { id: _id, ...rest } = d;
    void _id;
    await ref.set({
      ...rest,
      organizationId: orgId,
      installationId: instId,
      thingsboardDeviceId: null, // PENDIENTE: registrar el ID real desde Administración → Dispositivos.
      staleFactor: 2,
      status: 'PENDIENTE_VINCULACION',
      createdAt: now,
      updatedAt: now,
    });
    console.log(`✓ ${d.name} creado (pendiente de vinculación).`);
  }

  const email = arg('superadmin-email');
  if (email) {
    const auth = getAuth();
    let uid: string;
    let created = false;
    try {
      uid = (await auth.getUserByEmail(email)).uid;
    } catch {
      uid = (await auth.createUser({ email, displayName: 'Superadministrador' })).uid;
      created = true;
    }
    await db.collection('users').doc(uid).set(
      { email: email.toLowerCase(), displayName: 'Superadministrador', globalRole: 'SUPERADMIN', active: true, createdAt: now },
      { merge: true },
    );
    console.log(`✓ Superadministrador configurado: ${email}`);
    if (created) {
      const link = await auth.generatePasswordResetLink(email);
      console.log('  Enlace para definir la contraseña (compártalo de forma segura):');
      console.log(`  ${link}`);
    }
  }
  await db.collection('auditLogs').add({ actorId: 'seed', organizationId: orgId, action: 'SEED_EJECUTADO', target: null, details: {}, timestamp: now });
  console.log('Seed completado.');
}

main().catch((e) => {
  console.error('Error en el seed:', (e as Error).message);
  process.exit(1);
});

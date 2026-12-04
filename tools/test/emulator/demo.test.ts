import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initializeApp, deleteApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { DEMO_ORG, demoUserEmail, purgeDemo, seedDemo, tickDemo } from '../../src/demo';

const run = !!process.env.FIRESTORE_EMULATOR_HOST && !!process.env.FIREBASE_AUTH_EMULATOR_HOST;

describe.runIf(run)('Datos ficticios DEMO (cargar, simular, borrar)', () => {
  let app: App;
  let db: Firestore;
  let auth: Auth;
  const NOW = Date.UTC(2026, 11, 4, 15, 0, 0);
  beforeAll(async () => {
    app = initializeApp({ projectId: 'demo-gm-planta' }, 'demo-test');
    db = getFirestore(app);
    auth = getAuth(app);
    await db.doc('devices/monitor-1').set({ organizationId: 'org-inicial', name: 'MONITOR#1', status: 'PENDIENTE_VINCULACION' });
    await db.doc('devices/monitor-1/days/2026-12-04').set({ readings: [{ ts: NOW, v: { CO_raw: 1 } }] });
  });
  afterAll(async () => app && deleteApp(app));

  it('alias de correo +demo', () => {
    expect(demoUserEmail('Persona@Correo.com', 'demo-admin')).toBe('persona+demo-admin@correo.com');
    expect(demoUserEmail('a+x@b.c', 'demo-operador')).toBe('a+demo-operador@b.c');
  });

  it('carga, avanza y borra solo lo DEMO', async () => {
    await seedDemo(db, auth, { now: NOW, days: 3, usersBaseEmail: 'auditor@local.test', password: 'clave-demo-123' });
    const devs = await db.collection('devices').where('organizationId', '==', DEMO_ORG).get();
    expect(devs.size).toBe(4);
    const m2 = await db.doc('devices/demo-monitor-2').get();
    expect(m2.get('latest.values.MQ135_mV')).toBeTypeOf('number');
    expect(m2.get('demo')).toBe(true);
    expect((await db.doc('devices/demo-monitor-4').get()).get('credentialId')).toBeNull();
    const mem = await db.collection('memberships').where('organizationId', '==', DEMO_ORG).get();
    expect(mem.docs.map((d) => d.get('role')).sort()).toEqual(['ADMIN_CLIENTE', 'OPERADOR', 'VISUALIZADOR', 'VISUALIZADOR']);

    expect(await tickDemo(db, NOW + 10 * 60_000)).toBe(0); // aún no toca
    expect(await tickDemo(db, NOW + 46 * 60_000)).toBe(2); // monitor 1 y 2 (el 3 queda sin conexión)

    const counts = await purgeDemo(db, auth);
    expect(counts.dispositivos).toBe(4);
    expect((await db.collection('devices').where('organizationId', '==', DEMO_ORG).get()).size).toBe(0);
    expect((await db.collection('alertEvents').where('organizationId', '==', DEMO_ORG).get()).size).toBe(0);
    expect((await db.collection('users').where('demo', '==', true).get()).size).toBe(0);
    await expect(auth.getUserByEmail('auditor+demo-admin@local.test')).rejects.toThrow();
    expect((await db.doc(`organizations/${DEMO_ORG}`).get()).exists).toBe(false);
    // Lo real no se toca
    expect((await db.doc('devices/monitor-1').get()).exists).toBe(true);
    expect((await db.doc('devices/monitor-1/days/2026-12-04').get()).exists).toBe(true);
    expect(await tickDemo(db, NOW + 120 * 60_000)).toBe(0);
  });
});

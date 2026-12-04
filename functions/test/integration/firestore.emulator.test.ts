/**
 * Prueba de integración con los emuladores de Firebase (Auth + Firestore).
 * Se ejecuta solo si FIRESTORE_EMULATOR_HOST y FIREBASE_AUTH_EMULATOR_HOST están definidos:
 *   npm run test:emulators
 * Verifica el flujo real: ID token de Firebase → Admin SDK → FirestoreStore → autorización.
 */
import { describe, expect, it, beforeAll } from 'vitest';
import request from 'supertest';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { createApp } from '../../src/app';
import { loadConfig } from '../../src/config/env';
import { FirestoreStore } from '../../src/repositories/firestoreStore';
import { FirebaseIdentityProvider } from '../../src/services/identityProvider';
import { NotConfiguredNotifier } from '../../src/services/notificationService';
import { makeTb, defaultTbHandler, TB_ID_1 } from '../helpers';

const enabled = !!process.env.FIRESTORE_EMULATOR_HOST && !!process.env.FIREBASE_AUTH_EMULATOR_HOST;
const PROJECT = 'demo-gm-planta';

async function signIn(email: string, password: string): Promise<string> {
  const res = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const j = (await res.json()) as { idToken: string };
  return j.idToken;
}

describe.runIf(enabled)('Integración con emuladores de Firebase', () => {
  let app: ReturnType<typeof createApp>;
  let superToken = '';
  let viewerToken = '';
  let otherToken = '';

  beforeAll(async () => {
    if (!getApps().length) initializeApp({ projectId: PROJECT });
    const db = getFirestore();
    const auth = getAuth();
    const store = new FirestoreStore(db);
    const now = Date.now();
    const mk = async (email: string) => {
      try {
        return (await auth.getUserByEmail(email)).uid;
      } catch {
        return (await auth.createUser({ email, password: 'Prueba-12345' })).uid;
      }
    };
    const su = await mk('super@test.local');
    const vi = await mk('viewer@test.local');
    const ot = await mk('other@test.local');
    await store.createOrganization({ id: 'org-a', name: 'Cliente A', status: 'ACTIVO', createdAt: now });
    await store.createOrganization({ id: 'org-b', name: 'Cliente B', status: 'ACTIVO', createdAt: now });
    await store.createInstallation({ id: 'inst-a', organizationId: 'org-a', name: 'Planta A', location: '', description: '', status: 'ACTIVO', createdAt: now });
    await store.createInstallation({ id: 'inst-b', organizationId: 'org-b', name: 'Planta B', location: '', description: '', status: 'ACTIVO', createdAt: now });
    for (const [id, org, inst] of [['monitor-1', 'org-a', 'inst-a'], ['monitor-b', 'org-b', 'inst-b']]) {
      await store.createDevice({
        id, organizationId: org, installationId: inst, thingsboardDeviceId: null, name: id.toUpperCase(), description: '', hardware: '',
        expectedReportIntervalMinutes: 45, staleFactor: 2, status: 'PENDIENTE_VINCULACION', createdAt: now, updatedAt: now,
      });
    }
    await store.upsertUser({ uid: su, email: 'super@test.local', displayName: 'Super', globalRole: 'SUPERADMIN', active: true, createdAt: now });
    await store.upsertUser({ uid: vi, email: 'viewer@test.local', displayName: 'Viewer', globalRole: null, active: true, createdAt: now });
    await store.upsertUser({ uid: ot, email: 'other@test.local', displayName: 'Other', globalRole: null, active: true, createdAt: now });
    await store.upsertMembership({ userId: vi, organizationId: 'org-a', role: 'VISUALIZADOR', installationIds: null, active: true, createdAt: now });
    await store.upsertMembership({ userId: ot, organizationId: 'org-b', role: 'ADMIN_CLIENTE', installationIds: null, active: true, createdAt: now });

    const { tb } = makeTb(defaultTbHandler());
    app = createApp({ config: { ...loadConfig({}), rateLimitPerMinute: 1000 }, store, identity: new FirebaseIdentityProvider(auth), tb, notifier: new NotConfiguredNotifier(), now: Date.now, logger: { error: () => {} } });
    superToken = await signIn('super@test.local', 'Prueba-12345');
    viewerToken = await signIn('viewer@test.local', 'Prueba-12345');
    otherToken = await signIn('other@test.local', 'Prueba-12345');
  }, 30_000);

  it('verifica ID tokens reales y devuelve permisos del nivel', async () => {
    const res = await request(app).get('/api/me').set('Authorization', `Bearer ${viewerToken}`);
    expect(res.status).toBe(200);
    expect(res.body.memberships[0]).toMatchObject({ organizationId: 'org-a', role: 'VISUALIZADOR' });
    expect((await request(app).get('/api/me').set('Authorization', 'Bearer x.y.z')).status).toBe(401);
  });

  it('aislamiento entre organizaciones con Firestore real', async () => {
    const mine = await request(app).get('/api/devices').set('Authorization', `Bearer ${viewerToken}`);
    expect(mine.body.map((d: { id: string }) => d.id)).toEqual(['monitor-1']);
    expect((await request(app).get('/api/devices/monitor-b').set('Authorization', `Bearer ${viewerToken}`)).status).toBe(404);
  });

  it('superadmin vincula MONITOR#1 y el visualizador obtiene datos', async () => {
    const patch = await request(app)
      .patch('/api/admin/devices/monitor-1')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ thingsboardDeviceId: TB_ID_1, sensors: [{ telemetryKey: 'co_adc', name: 'MQ-7', unit: 'ADC' }] });
    expect(patch.status).toBe(200);
    const latest = await request(app).get('/api/devices/monitor-1/latest').set('Authorization', `Bearer ${viewerToken}`);
    expect(latest.body.latest[0]).toMatchObject({ key: 'co_adc', value: 340 });
  });

  it('usuarios por niveles: admin de cliente crea un visualizador en su organización (Auth real)', async () => {
    const res = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ email: `nuevo${Date.now()}@test.local`, displayName: 'Nuevo', organizationId: 'org-b', role: 'VISUALIZADOR' });
    expect(res.status).toBe(201);
    expect(res.body.passwordSetupLink).toContain('oobCode');
    const denied = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ email: 'x@test.local', displayName: 'X X', organizationId: 'org-a', role: 'VISUALIZADOR' });
    expect(denied.status).toBe(403);
  });

  it('reglas de Firestore bloquean el acceso directo desde clientes', async () => {
    const res = await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/devices/monitor-1`, {
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    expect(res.status).toBe(403);
  });
});

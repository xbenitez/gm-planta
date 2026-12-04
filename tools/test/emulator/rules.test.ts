/**
 * Pruebas de seguridad (reglas de Firestore) y del protocolo del firmware contra los emuladores.
 * Ejecutar con: npm run test:rules
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { arrayUnion, collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { deviceEmail, generateDeviceToken, dayKey } from '../../../shared/ingest';
import { randomBytes } from 'node:crypto';

const PROJECT = 'demo-gm-planta';
const FS = process.env.FIRESTORE_EMULATOR_HOST;
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const run = !!FS && !!AUTH;

let env: RulesTestEnvironment;
const now = Date.now();

async function seed() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const put = (p: string, d: Record<string, unknown>) => setDoc(doc(db, p), d);
    await put('organizations/org-a', { name: 'A', status: 'ACTIVO', createdAt: now });
    await put('organizations/org-b', { name: 'B', status: 'ACTIVO', createdAt: now });
    await put('installations/inst-a1', { organizationId: 'org-a', name: 'A1' });
    await put('installations/inst-a2', { organizationId: 'org-a', name: 'A2' });
    await put('installations/inst-b1', { organizationId: 'org-b', name: 'B1' });
    const user = (uid: string, extra: Record<string, unknown> = {}) =>
      put(`users/${uid}`, { email: `${uid}@t.test`, displayName: uid, globalRole: null, active: true, createdAt: now, ...extra });
    await user('super', { globalRole: 'SUPERADMIN' });
    await user('adminA');
    await user('operA');
    await user('viewA1');
    await user('outsider');
    await user('inactive', { active: false });
    const mem = (uid: string, org: string, role: string, installationIds: string[] | null = null) =>
      put(`memberships/${org}_${uid}`, { userId: uid, organizationId: org, role, installationIds, active: true, email: '', displayName: uid, createdAt: now });
    await mem('adminA', 'org-a', 'ADMIN_CLIENTE');
    await mem('operA', 'org-a', 'OPERADOR');
    await mem('viewA1', 'org-a', 'VISUALIZADOR', ['inst-a1']);
    await mem('inactive', 'org-a', 'ADMIN_CLIENTE');
    const dev = (id: string, org: string, inst: string, authUid: string | null) =>
      put(`devices/${id}`, { organizationId: org, installationId: inst, name: id, status: authUid ? 'VINCULADO' : 'PENDIENTE_VINCULACION', authUid, credentialId: null, sensors: [], attributes: {}, lastSeenAt: null });
    await dev('dev-a1', 'org-a', 'inst-a1', 'devuid-a1');
    await dev('dev-a2', 'org-a', 'inst-a2', 'devuid-a2');
    await dev('dev-b1', 'org-b', 'inst-b1', null);
    await put('alertEvents/ev1', { organizationId: 'org-a', installationId: 'inst-a1', deviceId: 'dev-a1', status: 'ABIERTA', acknowledgedAt: null, acknowledgedBy: null });
  });
}

const as = (uid: string | null) => (uid ? env.authenticatedContext(uid).firestore() : env.unauthenticatedContext().firestore());

describe.runIf(run)('Reglas de Firestore', () => {
  beforeAll(async () => {
    const [host, port] = FS!.split(':');
    env = await initializeTestEnvironment({
      projectId: PROJECT,
      firestore: { host, port: Number(port), rules: readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8') },
    });
  });
  afterAll(async () => env?.cleanup());
  beforeEach(async () => {
    await env.clearFirestore();
    await seed();
  });

  it('lectura por organización e instalación', async () => {
    await assertSucceeds(getDoc(doc(as('viewA1'), 'devices/dev-a1')));
    await assertFails(getDoc(doc(as('viewA1'), 'devices/dev-a2')));
    await assertFails(getDoc(doc(as('viewA1'), 'devices/dev-b1')));
    await assertSucceeds(getDoc(doc(as('adminA'), 'devices/dev-a2')));
    await assertSucceeds(getDoc(doc(as('super'), 'devices/dev-b1')));
    await assertFails(getDoc(doc(as('outsider'), 'devices/dev-a1')));
    await assertFails(getDoc(doc(as('inactive'), 'devices/dev-a1')));
    await assertFails(getDoc(doc(as(null), 'devices/dev-a1')));
  });

  it('consultas filtradas por organización e instalación', async () => {
    await assertSucceeds(getDocs(query(collection(as('adminA'), 'devices'), where('organizationId', '==', 'org-a'))));
    await assertFails(getDocs(query(collection(as('adminA'), 'devices'))));
    await assertSucceeds(
      getDocs(query(collection(as('viewA1'), 'devices'), where('organizationId', '==', 'org-a'), where('installationId', '==', 'inst-a1'))),
    );
    await assertFails(getDocs(query(collection(as('viewA1'), 'devices'), where('organizationId', '==', 'org-a'))));
    await assertSucceeds(getDocs(query(collection(as('super'), 'devices'))));
  });

  it('solo el superadministrador registra o edita dispositivos', async () => {
    await assertFails(updateDoc(doc(as('adminA'), 'devices/dev-a1'), { name: 'x' }));
    await assertFails(setDoc(doc(as('adminA'), 'devices/nuevo'), { organizationId: 'org-a', installationId: 'inst-a1' }));
    await assertSucceeds(setDoc(doc(as('super'), 'devices/nuevo'), { organizationId: 'org-a', installationId: 'inst-a1' }));
  });

  it('usuarios por niveles: solo se asignan niveles inferiores', async () => {
    const m = (uid: string, role: string, org = 'org-a') => ({ userId: uid, organizationId: org, role, installationIds: null, active: true, email: '', displayName: '', createdAt: now });
    await assertSucceeds(setDoc(doc(as('adminA'), 'memberships/org-a_nuevo'), m('nuevo', 'OPERADOR')));
    await assertFails(setDoc(doc(as('adminA'), 'memberships/org-a_nuevo2'), m('nuevo2', 'ADMIN_CLIENTE')));
    await assertFails(setDoc(doc(as('adminA'), 'memberships/org-b_nuevo'), m('nuevo', 'VISUALIZADOR', 'org-b')));
    await assertFails(setDoc(doc(as('operA'), 'memberships/org-a_nuevo3'), m('nuevo3', 'VISUALIZADOR')));
    await assertFails(setDoc(doc(as('adminA'), 'memberships/org-a_adminA'), m('adminA', 'VISUALIZADOR')));
    await assertFails(setDoc(doc(as('adminA'), 'memberships/org-a_x'), m('y', 'VISUALIZADOR')));
    await assertFails(setDoc(doc(as('adminA'), 'memberships/org-a_z'), m('z', 'SUPERADMIN')));
    await assertSucceeds(setDoc(doc(as('super'), 'memberships/org-b_nuevo'), m('nuevo', 'ADMIN_CLIENTE', 'org-b')));
    // Perfiles: un administrador crea perfiles sin rol global; nadie se autopromueve.
    await assertSucceeds(setDoc(doc(as('adminA'), 'users/nuevo'), { email: 'n@t.test', displayName: 'N', globalRole: null, active: true, createdInOrg: 'org-a', createdAt: now }));
    await assertFails(setDoc(doc(as('adminA'), 'users/nuevo2'), { email: 'n@t.test', displayName: 'N', globalRole: 'SUPERADMIN', active: true, createdInOrg: 'org-a', createdAt: now }));
    await assertFails(setDoc(doc(as('operA'), 'users/nuevo3'), { email: 'n@t.test', displayName: 'N', globalRole: null, active: true, createdInOrg: 'org-a', createdAt: now }));
    await assertFails(updateDoc(doc(as('adminA'), 'users/adminA'), { globalRole: 'SUPERADMIN' }));
    await assertSucceeds(updateDoc(doc(as('adminA'), 'users/adminA'), { displayName: 'Nuevo nombre' }));
  });

  it('confirmación de alertas desde nivel operador', async () => {
    await assertFails(updateDoc(doc(as('viewA1'), 'alertEvents/ev1'), { status: 'CONFIRMADA', acknowledgedAt: now, acknowledgedBy: 'viewA1' }));
    await assertFails(updateDoc(doc(as('operA'), 'alertEvents/ev1'), { status: 'CERRADA' }));
    await assertSucceeds(updateDoc(doc(as('operA'), 'alertEvents/ev1'), { status: 'CONFIRMADA', acknowledgedAt: now, acknowledgedBy: 'operA' }));
  });

  it('un dispositivo solo escribe sus propios datos', async () => {
    const dev = as('devuid-a1');
    const reading = { ts: now, v: { CO_raw: 312 } };
    await assertSucceeds(updateDoc(doc(dev, 'devices/dev-a1'), { latest: { ts: now, values: { CO_raw: 312 } }, lastSeenAt: serverTimestamp(), attributes: { fw: '1.0' } }));
    await assertFails(updateDoc(doc(dev, 'devices/dev-a1'), { name: 'hackeado' }));
    await assertFails(updateDoc(doc(dev, 'devices/dev-a2'), { latest: { ts: now, values: { a: 1 } }, lastSeenAt: serverTimestamp(), attributes: {} }));
    await assertFails(getDoc(doc(dev, 'devices/dev-a1')));
    const day = `devices/dev-a1/days/${dayKey(now)}`;
    await assertSucceeds(setDoc(doc(dev, day), { readings: [reading] }));
    await assertSucceeds(updateDoc(doc(dev, day), { readings: arrayUnion({ ts: now + 1000, v: { CO_raw: 315 } }) }));
    await assertSucceeds(updateDoc(doc(dev, day), { readings: arrayUnion(reading) })); // reintento: sin duplicar
    await assertFails(updateDoc(doc(dev, day), { readings: [{ ts: now, v: { CO_raw: 1 } }] })); // reescribir historial
    await assertFails(updateDoc(doc(dev, day), { readings: arrayUnion({ ts: now - 10 * 86_400_000, v: { CO_raw: 1 } }) })); // fecha fuera de rango
    await assertFails(setDoc(doc(as('devuid-a2'), `devices/dev-a1/days/2000-01-01`), { readings: [reading] }));
    await assertSucceeds(getDoc(doc(as('viewA1'), day)));
    await assertFails(getDoc(doc(as('viewA1'), `devices/dev-a2/days/${dayKey(now)}`)));
  });
});

describe.runIf(run)('Protocolo del firmware (REST, igual que el ESP8266)', () => {
  const authUrl = (path: string) => `http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:${path}?key=fake-api-key`;
  const fsBase = `http://${FS}/v1/projects/${PROJECT}/databases/(default)/documents`;

  async function post(url: string, body: unknown, token?: string) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as Record<string, unknown> };
  }

  /** Mismo cuerpo que construye firmware/common (gm_planta_cloud.h). */
  function commitBody(deviceId: string, ts: number, values: Record<string, number>) {
    const docs = `projects/${PROJECT}/databases/(default)/documents`;
    const fields = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { doubleValue: v }]));
    return {
      writes: [
        {
          update: { name: `${docs}/devices/${deviceId}/days/${dayKey(ts)}`, fields: {} },
          updateMask: { fieldPaths: [] },
          updateTransforms: [
            { fieldPath: 'readings', appendMissingElements: { values: [{ mapValue: { fields: { ts: { integerValue: String(ts) }, v: { mapValue: { fields } } } } }] } },
          ],
        },
        {
          update: {
            name: `${docs}/devices/${deviceId}`,
            fields: {
              latest: { mapValue: { fields: { ts: { integerValue: String(ts) }, values: { mapValue: { fields } } } } },
              attributes: { mapValue: { fields: { fw: { stringValue: 'gm-planta-fw 2.0' }, rssi: { integerValue: '-61' } } } },
            },
          },
          updateMask: { fieldPaths: ['latest', 'attributes'] },
          updateTransforms: [{ fieldPath: 'lastSeenAt', setToServerValue: 'REQUEST_TIME' }],
          currentDocument: { exists: true },
        },
      ],
    };
  }

  beforeAll(async () => {
    const [host, port] = FS!.split(':');
    env = await initializeTestEnvironment({
      projectId: PROJECT,
      firestore: { host, port: Number(port), rules: readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8') },
    });
    await env.clearFirestore();
    await seed();
  });
  afterAll(async () => env?.cleanup());

  it('credencial generada por la plataforma → inicio de sesión → envío de lecturas', async () => {
    const t = generateDeviceToken((n) => new Uint8Array(randomBytes(n)));
    const email = deviceEmail('dev-a1', t.credentialId);
    // Alta de la credencial (lo hace la plataforma con una app secundaria de Firebase Auth).
    const signUp = await post(authUrl('signUp'), { email, password: t.secret, returnSecureToken: true });
    expect(signUp.status).toBe(200);
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'devices/dev-a1'), { authUid: signUp.json.localId, credentialId: t.credentialId }));

    // Firmware: inicio de sesión con correo derivado del token.
    const signIn = await post(authUrl('signInWithPassword'), { email, password: t.secret, returnSecureToken: true });
    expect(signIn.status).toBe(200);
    const idToken = String(signIn.json.idToken);

    const ts = Date.now();
    const c1 = await post(`${fsBase}:commit`, commitBody('dev-a1', ts, { CO_raw: 312, CO_min: 300, CO_max: 330 }), idToken);
    expect(c1.status).toBe(200);
    const c2 = await post(`${fsBase}:commit`, commitBody('dev-a1', ts + 60_000, { CO_raw: 318, CO_min: 301, CO_max: 335 }), idToken);
    expect(c2.status).toBe(200);
    const retry = await post(`${fsBase}:commit`, commitBody('dev-a1', ts + 60_000, { CO_raw: 318, CO_min: 301, CO_max: 335 }), idToken);
    expect(retry.status).toBe(200);
    // Otro dispositivo con este token es rechazado.
    const other = await post(`${fsBase}:commit`, commitBody('dev-a2', ts, { x: 1 }), idToken);
    expect(other.status).toBe(403);
    // Token inválido.
    const bad = await post(authUrl('signInWithPassword'), { email, password: 'incorrecto', returnSecureToken: true });
    expect(bad.status).toBe(400);

    await env.withSecurityRulesDisabled(async (ctx) => {
      const day = (await getDoc(doc(ctx.firestore(), `devices/dev-a1/days/${dayKey(ts + 60_000)}`))).data();
      const readings = (day?.readings ?? []) as Array<{ ts: number }>;
      expect(readings.length).toBeGreaterThanOrEqual(1);
      expect(readings.filter((r) => r.ts === ts + 60_000)).toHaveLength(1);
      const d = (await getDoc(doc(ctx.firestore(), 'devices/dev-a1'))).data()!;
      expect(d.latest.values.CO_raw).toBe(318);
      expect(d.attributes.fw).toBe('gm-planta-fw 2.0');
      expect(typeof d.lastSeenAt.toMillis()).toBe('number');
    });
  });
});

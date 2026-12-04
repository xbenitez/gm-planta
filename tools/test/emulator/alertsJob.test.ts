import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initializeApp, deleteApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { runAlertEvaluation } from '../../src/alerts';
import { dayKey } from '../../../shared/ingest';

const run = !!process.env.FIRESTORE_EMULATOR_HOST;

describe.runIf(run)('Tarea programada de alertas (Admin SDK + emulador)', () => {
  let app: App;
  let db: Firestore;
  const NOW = Date.now();
  beforeAll(async () => {
    app = initializeApp({ projectId: 'demo-gm-planta' }, 'alerts-test');
    db = getFirestore(app);
    await db.doc('devices/dev-x').set({
      organizationId: 'org-a', installationId: 'inst-a1', name: 'MONITOR#X', status: 'VINCULADO', expectedReportIntervalMinutes: 30, staleFactor: 2,
      sensors: [{ telemetryKey: 'co', name: 'MQ-7', unit: 'ADC', calibrationStatus: 'SIN_CALIBRAR' }],
      latest: { ts: NOW - 60_000, values: { co: 600 } },
    });
    await db.doc('alertRules/r1').set({ organizationId: 'org-a', deviceId: 'dev-x', telemetryKey: 'co', name: 'CO alto', condition: 'GT', threshold: 500, severity: 'ADVERTENCIA', persistenceSamples: 2, notifyEmail: true, enabled: true });
    await db.doc('alertRules/r2').set({ organizationId: 'org-a', deviceId: 'dev-x', telemetryKey: null, name: 'Sin datos', condition: 'NO_DATA', threshold: null, severity: 'INFO', persistenceSamples: 1, notifyEmail: false, enabled: true });
  });
  afterAll(async () => app && deleteApp(app));

  const setReadings = (vals: number[]) =>
    db.doc(`devices/dev-x/days/${dayKey(NOW)}`).set({ readings: vals.map((v, i) => ({ ts: NOW - (vals.length - i) * 60_000, v: { co: v } })) });
  const open = async () => (await db.collection('alertEvents').where('deviceId', '==', 'dev-x').where('status', '==', 'ABIERTA').get()).docs.map((d) => d.data());

  it('crea, deduplica y cierra; no simula notificaciones', async () => {
    await setReadings([100, 600]);
    expect((await runAlertEvaluation(db, NOW)).created).toBe(0);
    await setReadings([100, 600, 650]);
    const s1 = await runAlertEvaluation(db, NOW);
    expect(s1.created).toBe(1);
    const ev = (await open())[0];
    expect(ev.uncalibrated).toBe(true);
    expect(ev.notificationStatus).toBe('PENDIENTE_PROVEEDOR');
    expect((await runAlertEvaluation(db, NOW)).updated).toBe(1);
    expect(await open()).toHaveLength(1);
    await setReadings([100, 600, 650, 200]);
    expect((await runAlertEvaluation(db, NOW)).closed).toBe(1);
    expect(await open()).toHaveLength(0);
  });

  it('ausencia de datos según el intervalo del dispositivo', async () => {
    await db.doc('devices/dev-x').update({ latest: { ts: NOW - 3 * 3_600_000, values: { co: 1 } } });
    await setReadings([]);
    const s = await runAlertEvaluation(db, NOW);
    expect(s.created).toBeGreaterThanOrEqual(1);
    expect((await open()).some((e) => e.type === 'SIN_DATOS')).toBe(true);
  });
});

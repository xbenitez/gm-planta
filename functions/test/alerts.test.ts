import { describe, expect, it } from 'vitest';
import { evaluateNoData, evaluateThreshold, runAlertEvaluation } from '../src/services/alertService';
import { NotConfiguredNotifier } from '../src/services/notificationService';
import { jsonResponse, makeTb, NOW, seedStore } from './helpers';

const pts = (...vals: number[]) => vals.map((v, i) => ({ ts: i + 1, value: v, raw: String(v) }));

describe('Evaluación de reglas', () => {
  it('activación por umbral', () => {
    expect(evaluateThreshold({ condition: 'GT', threshold: 100, persistenceSamples: 1 }, pts(50, 150)).triggered).toBe(true);
    expect(evaluateThreshold({ condition: 'GT', threshold: 100, persistenceSamples: 1 }, pts(150, 50)).triggered).toBe(false);
    expect(evaluateThreshold({ condition: 'LTE', threshold: 10, persistenceSamples: 1 }, pts(10)).triggered).toBe(true);
  });
  it('persistencia: requiere N lecturas consecutivas', () => {
    expect(evaluateThreshold({ condition: 'GT', threshold: 100, persistenceSamples: 3 }, pts(150, 50, 150, 150)).triggered).toBe(false);
    expect(evaluateThreshold({ condition: 'GT', threshold: 100, persistenceSamples: 3 }, pts(150, 150, 150)).triggered).toBe(true);
    expect(evaluateThreshold({ condition: 'GT', threshold: 100, persistenceSamples: 3 }, pts(150)).triggered).toBe(false);
  });
  it('ausencia de datos', () => {
    const device = { expectedReportIntervalMinutes: 45, staleFactor: 2 };
    expect(evaluateNoData({ threshold: null }, device, NOW - 100 * 60_000, NOW)).toEqual({ triggered: true, evaluable: true });
    expect(evaluateNoData({ threshold: null }, device, NOW - 60 * 60_000, NOW)).toEqual({ triggered: false, evaluable: true });
    expect(evaluateNoData({ threshold: null }, device, null, NOW).triggered).toBe(true);
    expect(evaluateNoData({ threshold: null }, { expectedReportIntervalMinutes: null, staleFactor: 2 }, null, NOW).evaluable).toBe(false);
  });
});

describe('Tarea programada de alertas', () => {
  async function setup(values: string[]) {
    const store = await seedStore();
    await store.createAlertRule({
      id: 'r1', organizationId: 'org-a', deviceId: 'dev-1', telemetryKey: 'co_adc', name: 'CO alto', condition: 'GT', threshold: 500,
      severity: 'ADVERTENCIA', persistenceSamples: 1, notifyEmail: true, enabled: true, createdAt: NOW, updatedAt: NOW,
    });
    let current = values;
    const { tb } = makeTb(() => jsonResponse({ co_adc: current.map((v, i) => ({ ts: NOW - i * 60_000, value: v })) }));
    return { store, tb, set: (v: string[]) => (current = v) };
  }

  it('crea, deduplica y cierra eventos', async () => {
    const { store, tb, set } = await setup(['600']);
    const n = new NotConfiguredNotifier();
    const s1 = await runAlertEvaluation(store, tb, NOW, n);
    expect(s1.created).toBe(1);
    tb.clearCache();
    const s2 = await runAlertEvaluation(store, tb, NOW + 1, n);
    expect(s2).toMatchObject({ created: 0, updated: 1 });
    const open = await store.listAlertEvents({ status: ['ABIERTA'] });
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ uncalibrated: true, value: 600, notificationStatus: 'PENDIENTE_PROVEEDOR' });
    set(['100']);
    const s3 = await runAlertEvaluation(store, tb, NOW + 2, n);
    expect(s3.closed).toBe(1);
    expect(await store.listAlertEvents({ status: ['ABIERTA'] })).toHaveLength(0);
  });

  it('registra errores de integración sin inventar datos', async () => {
    const store = await seedStore();
    await store.createAlertRule({
      id: 'r1', organizationId: 'org-a', deviceId: 'dev-1', telemetryKey: 'co_adc', name: 'CO', condition: 'GT', threshold: 1,
      severity: 'INFO', persistenceSamples: 1, notifyEmail: false, enabled: true, createdAt: NOW, updatedAt: NOW,
    });
    const { tb } = makeTb(() => jsonResponse({}, 401));
    const s = await runAlertEvaluation(store, tb, NOW, new NotConfiguredNotifier());
    expect(s.integrationErrors).toBe(1);
    const ev = await store.listAlertEvents({});
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ type: 'INTEGRACION', value: null });
  });
});

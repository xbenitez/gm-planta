import { describe, expect, it } from 'vitest';
import { generateScheduledReports } from '../src/scheduled/reports';
import { eligibleEvidence, validateInsights, type Evidence } from '../src/services/intelligence/types';
import { loadConfig } from '../src/config/env';
import { computeStats } from '../src/shared/telemetry';
import { defaultTbHandler, makeTb, NOW, seedStore } from './helpers';

describe('Reportes programados', () => {
  it('genera un reporte por instalación con dispositivos vinculados', async () => {
    const store = await seedStore();
    const { tb } = makeTb(defaultTbHandler());
    const r = await generateScheduledReports(store, tb, loadConfig({}), NOW, 86_400_000);
    expect(r.generated).toBe(3); // inst-a1 (dev-1), inst-a2 (dev-3), inst-b1 (dev-b)
    const reports = await store.listReports({});
    expect(reports.every((x) => x.generatedBy === 'sistema')).toBe(true);
  });
});

describe('GM_PLANTA INTELLIGENCE (arquitectura)', () => {
  const ev = (id: string, unit: string, n: number): Evidence => ({
    id, deviceId: 'd', deviceName: 'D', telemetryKey: 'k', label: 'L', unit, calibrationStatus: 'SIN_CALIBRAR', periodStart: 0, periodEnd: 1,
    stats: computeStats(Array.from({ length: n }, (_, i) => ({ ts: i, value: i, raw: String(i) }))),
  });
  it('excluye variables sin unidad o sin muestras suficientes', () => {
    expect(eligibleEvidence([ev('a', 'V', 5), ev('b', '', 5), ev('c', 'V', 1)]).map((e) => e.id)).toEqual(['a']);
  });
  it('descarta afirmaciones sin evidencia verificable', () => {
    const out = validateInsights(
      [
        { kind: 'TENDENCIA', text: 'ok', evidenceIds: ['a'], confidence: 'MEDIA' },
        { kind: 'TENDENCIA', text: 'inventado', evidenceIds: [], confidence: 'ALTA' },
        { kind: 'TENDENCIA', text: 'otra', evidenceIds: ['zzz'], confidence: 'ALTA' },
      ],
      [ev('a', 'V', 5)],
    );
    expect(out.map((i) => i.text)).toEqual(['ok']);
  });
});

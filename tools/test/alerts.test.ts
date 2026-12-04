import { describe, expect, it } from 'vitest';
import { evaluateNoData, evaluateThreshold } from '../src/alerts';

const NOW = Date.UTC(2026, 11, 4, 12);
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

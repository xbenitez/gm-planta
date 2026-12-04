import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FreshnessBadge, CalibrationBadge } from '@/components/common/StatusBadge';
import { formatDateTime, formatValue, localInputToUtc, utcToLocalInput } from '@/utils/format';
import { demoSeries } from '@/services/api/demoData';

describe('Visualización de fechas', () => {
  it('muestra la hora en America/Guayaquil (UTC-5)', () => {
    const ts = Date.UTC(2026, 11, 1, 17, 30); // 17:30 UTC
    expect(formatDateTime(ts)).toContain('12:30');
    expect(formatDateTime(null)).toBe('—');
  });
  it('convierte entradas locales a UTC y viceversa', () => {
    const ts = localInputToUtc('2026-12-01T12:30')!;
    expect(new Date(ts).toISOString()).toBe('2026-12-01T17:30:00.000Z');
    expect(utcToLocalInput(ts)).toBe('2026-12-01T12:30');
  });
  it('no presenta ceros cuando no hay datos', () => {
    expect(formatValue(null)).toBe('—');
    expect(formatValue(undefined)).toBe('—');
  });
});

describe('Indicadores de estado', () => {
  it.each([
    ['RECIENTE', 'Datos recientes'],
    ['ATRASADO', 'Datos atrasados'],
    ['SIN_MEDICIONES', 'Sin mediciones'],
    ['ERROR_CONSULTA', 'Error de consulta'],
    ['DESCONOCIDO', 'Estado desconocido'],
    ['NO_CONFIGURADO', 'No configurado'],
  ] as const)('%s', (status, label) => {
    render(<FreshnessBadge status={status} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });
  it('marca lecturas sin calibrar', () => {
    render(<CalibrationBadge status="SIN_CALIBRAR" />);
    expect(screen.getByText('Sin calibrar')).toBeInTheDocument();
  });
});

describe('Datos de demostración', () => {
  it('respetan el intervalo de 45 min de MONITOR#1 (no inventan mediciones entre transmisiones)', () => {
    const now = Date.UTC(2026, 11, 1, 12, 0);
    const pts = demoSeries('demo_co_adc', now - 86_400_000, now, now);
    for (let i = 1; i < pts.length; i++) expect((pts[i].ts - pts[i - 1].ts) % (45 * 60_000)).toBe(0);
    expect(pts.length).toBeLessThanOrEqual(33);
  });
  it('MONITOR#3 no tiene series inventadas', () => {
    expect(demoSeries('cualquier_clave', 0, Date.now(), Date.now())).toEqual([]);
  });
});

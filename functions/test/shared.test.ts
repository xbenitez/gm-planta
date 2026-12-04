import { describe, expect, it } from 'vitest';
import { computeFreshness, computeStats, markGaps, toNumberOrNull, chooseAggregation, toCsv } from '../src/shared/telemetry';
import { assignableRoles, canAssignRole, roleHasPermission } from '../src/shared/roles';

describe('Conversión segura de valores', () => {
  it('convierte cadenas numéricas', () => {
    expect(toNumberOrNull('12.5')).toBe(12.5);
    expect(toNumberOrNull(' -3 ')).toBe(-3);
    expect(toNumberOrNull('1e3')).toBe(1000);
    expect(toNumberOrNull(7)).toBe(7);
  });
  it('no inventa ceros para valores vacíos o inválidos', () => {
    for (const v of ['', '  ', 'null', 'NaN', 'abc', '12abc', null, undefined, {}, Infinity]) expect(toNumberOrNull(v)).toBeNull();
  });
});

describe('Estado de actualización', () => {
  const now = 1_000_000_000_000;
  it('no configurado si no está vinculado', () => {
    expect(computeFreshness({ linked: false, lastTs: now, expectedIntervalMinutes: 45, now })).toBe('NO_CONFIGURADO');
  });
  it('sin mediciones si no hay último valor', () => {
    expect(computeFreshness({ linked: true, lastTs: null, expectedIntervalMinutes: 45, now })).toBe('SIN_MEDICIONES');
  });
  it('reciente dentro de 2 × intervalo, atrasado fuera', () => {
    expect(computeFreshness({ linked: true, lastTs: now - 89 * 60_000, expectedIntervalMinutes: 45, now })).toBe('RECIENTE');
    expect(computeFreshness({ linked: true, lastTs: now - 91 * 60_000, expectedIntervalMinutes: 45, now })).toBe('ATRASADO');
  });
  it('factor configurable', () => {
    expect(computeFreshness({ linked: true, lastTs: now - 120 * 60_000, expectedIntervalMinutes: 45, staleFactor: 3, now })).toBe('RECIENTE');
  });
  it('desconocido si no hay intervalo configurado', () => {
    expect(computeFreshness({ linked: true, lastTs: now, expectedIntervalMinutes: null, now })).toBe('DESCONOCIDO');
  });
  it('error de consulta', () => {
    expect(computeFreshness({ linked: true, lastTs: null, expectedIntervalMinutes: 45, now, error: true })).toBe('ERROR_CONSULTA');
  });
});

describe('Estadísticas', () => {
  it('calcula min, max, promedio, delta e ignora nulos', () => {
    const s = computeStats([
      { ts: 3, value: 30, raw: '30' },
      { ts: 1, value: 10, raw: '10' },
      { ts: 2, value: null, raw: 'x' },
      { ts: 4, value: 20, raw: '20' },
    ]);
    expect(s).toMatchObject({ count: 3, last: 20, lastTs: 4, min: 10, max: 30, avg: 20, delta: -10, insufficient: false });
  });
  it('marca muestras insuficientes', () => {
    expect(computeStats([{ ts: 1, value: 1, raw: '1' }]).insufficient).toBe(true);
    expect(computeStats([]).count).toBe(0);
    expect(computeStats([]).avg).toBeNull();
  });
});

describe('Vacíos e históricos', () => {
  it('inserta nulos en huecos sin interpolar', () => {
    const min = 60_000;
    const out = markGaps(
      [
        { ts: 0, value: 1, raw: '1' },
        { ts: 45 * min, value: 2, raw: '2' },
        { ts: 400 * min, value: 3, raw: '3' },
      ],
      45,
    );
    expect(out).toHaveLength(4);
    expect(out[2].value).toBeNull();
  });
  it('elige agregación para rangos extensos', () => {
    expect(chooseAggregation(0, 86_400_000).agg).toBe('NONE');
    expect(chooseAggregation(0, 30 * 86_400_000)).toEqual({ agg: 'AVG', interval: 3 * 3_600_000 });
  });
  it('genera CSV con escape', () => {
    expect(toCsv([{ a: 'x,y', b: null }], ['a', 'b'])).toBe('a,b\n"x,y",');
  });
});

describe('Niveles de acceso', () => {
  it('la jerarquía impide asignar niveles iguales o superiores', () => {
    expect(canAssignRole('ADMIN_CLIENTE', 'OPERADOR')).toBe(true);
    expect(canAssignRole('ADMIN_CLIENTE', 'VISUALIZADOR')).toBe(true);
    expect(canAssignRole('ADMIN_CLIENTE', 'ADMIN_CLIENTE')).toBe(false);
    expect(canAssignRole('ADMIN_CLIENTE', 'SUPERADMIN')).toBe(false);
    expect(canAssignRole('OPERADOR', 'VISUALIZADOR')).toBe(false);
    expect(canAssignRole('SUPERADMIN', 'ADMIN_CLIENTE')).toBe(true);
    expect(assignableRoles('ADMIN_CLIENTE')).toEqual(['OPERADOR', 'VISUALIZADOR']);
  });
  it('permisos por nivel', () => {
    expect(roleHasPermission('VISUALIZADOR', 'devices:manage')).toBe(false);
    expect(roleHasPermission('VISUALIZADOR', 'history:view')).toBe(true);
    expect(roleHasPermission('OPERADOR', 'alerts:acknowledge')).toBe(true);
    expect(roleHasPermission('OPERADOR', 'users:manage')).toBe(false);
    expect(roleHasPermission('ADMIN_CLIENTE', 'integrations:manage')).toBe(false);
    expect(roleHasPermission('SUPERADMIN', 'integrations:manage')).toBe(true);
  });
});

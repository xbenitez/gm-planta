import { describe, expect, it } from 'vitest';
import { normalizeTimeseries, ThingsboardError } from '../src/services/thingsboardService';
import { jsonResponse, makeTb, TB_ID_1, NOW } from './helpers';

describe('thingsboardService', () => {
  it('usa la cabecera X-Authorization: ApiKey y consulta claves', async () => {
    const { tb, calls } = makeTb(() => jsonResponse(['co_adc', 'temp']));
    expect(await tb.getTimeseriesKeys(TB_ID_1)).toEqual(['co_adc', 'temp']);
    expect(calls[0].url).toBe(`https://thingsboard.cloud/api/plugins/telemetry/DEVICE/${TB_ID_1}/keys/timeseries`);
    expect(calls[0].headers['X-Authorization']).toBe('ApiKey test-key');
  });

  it('normaliza valores en texto y descarta timestamps inválidos', () => {
    const s = normalizeTimeseries({ a: [{ ts: '100', value: '1.5' }, { ts: null, value: '2' }, { ts: 50, value: 'abc' }], b: 'x' });
    expect(s.a).toEqual([
      { ts: 50, value: null, raw: 'abc' },
      { ts: 100, value: 1.5, raw: '1.5' },
    ]);
    expect(s.b).toBeUndefined();
  });

  it('últimos valores: clave sin datos devuelve nulos, no ceros', async () => {
    const { tb } = makeTb(() => jsonResponse({ co_adc: [{ ts: NOW, value: '321' }] }));
    const latest = await tb.getLatest(TB_ID_1, ['co_adc', 'inexistente']);
    expect(latest).toEqual([
      { key: 'co_adc', ts: NOW, value: 321, raw: '321' },
      { key: 'inexistente', ts: null, value: null, raw: null },
    ]);
  });

  it('dispositivo sin datos devuelve series vacías', async () => {
    const { tb } = makeTb(() => jsonResponse({}));
    const h = await tb.getHistory(TB_ID_1, { keys: ['co_adc'], startTs: 1, endTs: 2 });
    expect(h).toEqual({ co_adc: [] });
  });

  it('envía agregación e intervalo en históricos', async () => {
    const { tb, calls } = makeTb(() => jsonResponse({}));
    await tb.getHistory(TB_ID_1, { keys: ['a'], startTs: 1, endTs: 2, agg: 'AVG', interval: 3_600_000, limit: 10 });
    const u = new URL(calls[0].url);
    expect(u.searchParams.get('agg')).toBe('AVG');
    expect(u.searchParams.get('interval')).toBe('3600000');
    expect(u.searchParams.get('limit')).toBe('10');
  });

  it('error de autenticación con mensaje claro y sin reintentos', async () => {
    const { tb, calls } = makeTb(() => jsonResponse({ message: 'secret detail' }, 401));
    await expect(tb.getTimeseriesKeys(TB_ID_1)).rejects.toMatchObject({ code: 'TB_AUTENTICACION' });
    expect(calls).toHaveLength(1);
  });

  it('dispositivo inexistente', async () => {
    const { tb } = makeTb(() => jsonResponse({}, 404));
    await expect(tb.getLatest(TB_ID_1, ['a'])).rejects.toMatchObject({ code: 'TB_DISPOSITIVO_INEXISTENTE', status: 404 });
  });

  it('servicio no disponible: reintenta de forma limitada', async () => {
    let n = 0;
    const { tb, calls } = makeTb(() => (++n < 3 ? jsonResponse({}, 503) : jsonResponse(['ok'])));
    expect(await tb.getTimeseriesKeys(TB_ID_1)).toEqual(['ok']);
    expect(calls).toHaveLength(3);
    const { tb: tb2, calls: c2 } = makeTb(() => jsonResponse({}, 503));
    await expect(tb2.getTimeseriesKeys(TB_ID_1)).rejects.toMatchObject({ code: 'TB_NO_DISPONIBLE' });
    expect(c2).toHaveLength(3);
  });

  it('límite de solicitudes y errores de conexión', async () => {
    const { tb } = makeTb(() => jsonResponse({}, 429));
    await expect(tb.getTimeseriesKeys(TB_ID_1)).rejects.toMatchObject({ code: 'TB_LIMITE' });
    const { tb: tb2 } = makeTb(() => {
      throw new TypeError('fetch failed');
    });
    await expect(tb2.getTimeseriesKeys(TB_ID_1)).rejects.toMatchObject({ code: 'TB_CONEXION' });
  });

  it('tiempo de espera excedido', async () => {
    const { tb } = makeTb(() => {
      const e = new Error('aborted');
      e.name = 'AbortError';
      throw e;
    });
    await expect(tb.getTimeseriesKeys(TB_ID_1)).rejects.toMatchObject({ code: 'TB_TIMEOUT' });
  });

  it('rechaza identificadores inválidos sin llamar a ThingsBoard', async () => {
    const { tb, calls } = makeTb(() => jsonResponse([]));
    await expect(tb.getTimeseriesKeys('../admin')).rejects.toBeInstanceOf(ThingsboardError);
    expect(calls).toHaveLength(0);
  });

  it('cachea últimos valores durante el TTL', async () => {
    const { tb, calls } = makeTb(() => jsonResponse({ a: [{ ts: 1, value: '1' }] }));
    await tb.getLatest(TB_ID_1, ['a']);
    await tb.getLatest(TB_ID_1, ['a']);
    expect(calls).toHaveLength(1);
  });

  it('sin credencial configurada informa integración no configurada', async () => {
    const { tb } = makeTb(() => jsonResponse([]), { apiKey: null });
    expect(tb.configured).toBe(false);
    await expect(tb.getTimeseriesKeys(TB_ID_1)).rejects.toMatchObject({ code: 'INTEGRACION_NO_CONFIGURADA' });
  });
});

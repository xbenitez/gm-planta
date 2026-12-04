import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { auth, buildTestApp, jsonResponse, NOW } from './helpers';

describe('Autenticación', () => {
  it('health es público y no expone secretos', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain('test-key');
  });
  it('usuario sin sesión → 401', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).get('/api/devices');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('NO_AUTENTICADO');
  });
  it('token inválido → 401', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).get('/api/devices').set('Authorization', 'Bearer falso');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_INVALIDO');
  });
  it('usuario desactivado → 403', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).get('/api/me').set(auth('ghost'));
    expect(res.status).toBe(403);
  });
  it('usuario no registrado en GM_PLANTA → 403', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).get('/api/me').set(auth('desconocido'));
    expect(res.status).toBe(403);
  });
  it('usuario autorizado obtiene su perfil y permisos de su nivel', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).get('/api/me').set(auth('viewer-a'));
    expect(res.status).toBe(200);
    expect(res.body.memberships[0]).toMatchObject({ organizationId: 'org-a', role: 'VISUALIZADOR', organizationName: 'Cliente A' });
    expect(res.body.permissions).toContain('history:view');
    expect(res.body.permissions).not.toContain('devices:manage');
  });
});

describe('Permisos por organización, instalación y dispositivo', () => {
  it('un cliente solo ve sus dispositivos', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).get('/api/devices').set(auth('viewer-a'));
    expect(res.status).toBe(200);
    expect(res.body.map((d: { id: string }) => d.id).sort()).toEqual(['dev-1', 'dev-2', 'dev-3']);
  });
  it('un cliente no puede consultar dispositivos de otra organización (aunque conozca el ID)', async () => {
    const { app, calls } = await buildTestApp();
    for (const path of ['/api/devices/dev-b', '/api/devices/dev-b/latest', `/api/devices/dev-b/history?keys=co_adc&startTs=${NOW - 1000}&endTs=${NOW}`]) {
      const res = await request(app).get(path).set(auth('viewer-a'));
      expect(res.status).toBe(404);
    }
    expect(calls).toHaveLength(0);
  });
  it('restricción por instalación', async () => {
    const { app } = await buildTestApp();
    const list = await request(app).get('/api/devices').set(auth('viewer-a1'));
    expect(list.body.map((d: { id: string }) => d.id).sort()).toEqual(['dev-1', 'dev-2']);
    expect((await request(app).get('/api/devices/dev-3').set(auth('viewer-a1'))).status).toBe(404);
    expect((await request(app).get('/api/installations/inst-a2/overview').set(auth('viewer-a1'))).status).toBe(404);
  });
  it('un visualizador no puede realizar operaciones administrativas', async () => {
    const { app } = await buildTestApp();
    const attempts = [
      request(app).post('/api/admin/devices').set(auth('viewer-a')).send({}),
      request(app).patch('/api/admin/devices/dev-1').set(auth('viewer-a')).send({ name: 'x' }),
      request(app).post('/api/admin/alert-rules').set(auth('viewer-a')).send({}),
      request(app).post('/api/admin/clients').set(auth('viewer-a')).send({ name: 'X' }),
      request(app).get('/api/admin/users').set(auth('viewer-a')),
      request(app).post('/api/admin/users').set(auth('viewer-a')).send({}),
      request(app).post('/api/reports/generate').set(auth('viewer-a')).send({}),
    ];
    for (const res of await Promise.all(attempts)) expect(res.status).toBe(403);
  });
  it('un administrador de cliente no puede crear clientes ni dispositivos', async () => {
    const { app } = await buildTestApp();
    expect((await request(app).post('/api/admin/clients').set(auth('admin-a')).send({ name: 'Nuevo' })).status).toBe(403);
    expect((await request(app).post('/api/admin/devices').set(auth('admin-a')).send({})).status).toBe(403);
  });
  it('un administrador de cliente no puede configurar alertas de otra organización', async () => {
    const { app } = await buildTestApp();
    const res = await request(app)
      .post('/api/admin/alert-rules')
      .set(auth('admin-a'))
      .send({ deviceId: 'dev-b', telemetryKey: 'co_adc', name: 'x', condition: 'GT', threshold: 1 });
    expect(res.status).toBe(404);
  });
});

describe('Telemetría vía backend', () => {
  it('últimos valores con fecha real y estado', async () => {
    const { app, calls } = await buildTestApp();
    const res = await request(app).get('/api/devices/dev-1/latest').set(auth('viewer-a'));
    expect(res.status).toBe(200);
    expect(res.body.latest[0]).toMatchObject({ key: 'co_adc', value: 340, ts: NOW - 600_000 });
    expect(res.body.freshness).toBe('RECIENTE');
    expect(calls[0].headers['X-Authorization']).toBe('ApiKey test-key');
    expect(JSON.stringify(res.body)).not.toContain('test-key');
  });
  it('dispositivo pendiente de vinculación', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).get('/api/devices/dev-2/latest').set(auth('viewer-a'));
    expect(res.body.freshness).toBe('NO_CONFIGURADO');
    const h = await request(app).get(`/api/devices/dev-2/history?keys=co_adc&startTs=${NOW - 1000}&endTs=${NOW}`).set(auth('viewer-a'));
    expect(h.status).toBe(409);
    expect(h.body.error.code).toBe('DISPOSITIVO_NO_CONFIGURADO');
  });
  it('error de ThingsBoard se muestra como error real (sin datos simulados)', async () => {
    const { app } = await buildTestApp(() => jsonResponse({}, 503));
    const res = await request(app).get('/api/devices/dev-1/latest').set(auth('viewer-a'));
    expect(res.body.freshness).toBe('ERROR_CONSULTA');
    expect(res.body.latest).toEqual([]);
    expect(res.body.error).toMatch(/no está disponible/);
  });
  it('históricos con estadísticas y validación de rango', async () => {
    const { app } = await buildTestApp();
    const ok = await request(app).get(`/api/devices/dev-1/history?keys=co_adc&startTs=${NOW - 86_400_000}&endTs=${NOW}`).set(auth('viewer-a'));
    expect(ok.status).toBe(200);
    expect(ok.body.stats.co_adc).toMatchObject({ count: 3, min: 300, max: 340, last: 340, delta: 20 });
    const bad = await request(app).get(`/api/devices/dev-1/history?keys=co_adc&startTs=${NOW}&endTs=${NOW - 1}`).set(auth('viewer-a'));
    expect(bad.status).toBe(400);
    const tooLong = await request(app).get(`/api/devices/dev-1/history?keys=co_adc&startTs=${NOW - 400 * 86_400_000}&endTs=${NOW}`).set(auth('viewer-a'));
    expect(tooLong.status).toBe(400);
    const notConfigured = await request(app).get(`/api/devices/dev-1/history?keys=otra&startTs=${NOW - 1000}&endTs=${NOW}`).set(auth('viewer-a'));
    expect(notConfigured.status).toBe(400);
  });
  it('exporta CSV', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).get(`/api/devices/dev-1/history?keys=co_adc&startTs=${NOW - 86_400_000}&endTs=${NOW}&format=csv`).set(auth('viewer-a'));
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text).toContain('timestamp_ms,fecha_utc,variable,etiqueta,unidad,valor');
  });
  it('overview calcula KPIs', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).get('/api/installations/inst-a1/overview').set(auth('viewer-a'));
    expect(res.status).toBe(200);
    expect(res.body.kpis).toMatchObject({ registeredDevices: 2, devicesWithRecentData: 1, activeAlerts: 0, lastUpdateTs: NOW - 600_000 });
  });
});

describe('Administración de dispositivos y alertas', () => {
  it('superadmin vincula un dispositivo pendiente con su ID real y configura variables', async () => {
    const { app, store } = await buildTestApp();
    const res = await request(app)
      .patch('/api/admin/devices/dev-2')
      .set(auth('super'))
      .send({
        thingsboardDeviceId: '33333333-3333-4333-8333-333333333333',
        expectedReportIntervalMinutes: 45,
        sensors: [{ telemetryKey: 'mq135_raw', name: 'MQ-135', unit: 'ADC' }],
      });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('VINCULADO');
    expect(res.body.sensors[0]).toMatchObject({ telemetryKey: 'mq135_raw', calibrationStatus: 'SIN_CALIBRAR' });
    expect(store.audit.some((a) => a.action === 'DISPOSITIVO_ACTUALIZADO')).toBe(true);
  });
  it('rechaza IDs de ThingsBoard inválidos', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).patch('/api/admin/devices/dev-2').set(auth('super')).send({ thingsboardDeviceId: 'abc' });
    expect(res.status).toBe(400);
  });
  it('descubre claves de telemetría', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).get('/api/admin/thingsboard/devices/11111111-1111-4111-8111-111111111111/keys').set(auth('super'));
    expect(res.body.keys).toEqual(['co_adc', 'rssi']);
  });
  it('admin de cliente crea regla, operador confirma la alerta', async () => {
    const { app, store } = await buildTestApp();
    const rule = await request(app)
      .post('/api/admin/alert-rules')
      .set(auth('admin-a'))
      .send({ deviceId: 'dev-1', telemetryKey: 'co_adc', name: 'CO alto', condition: 'GT', threshold: 500 });
    expect(rule.status).toBe(201);
    const ev = await store.createAlertEvent({
      organizationId: 'org-a', installationId: 'inst-a1', deviceId: 'dev-1', ruleId: rule.body.id, type: 'UMBRAL', telemetryKey: 'co_adc',
      severity: 'ADVERTENCIA', value: 600, uncalibrated: true, message: 'x', dedupKey: 'k', status: 'ABIERTA', createdAt: NOW, lastSeenAt: NOW,
      acknowledgedAt: null, acknowledgedBy: null, closedAt: null, notificationStatus: 'NO_SOLICITADA',
    });
    expect((await request(app).post(`/api/alerts/${ev.id}/acknowledge`).set(auth('viewer-a'))).status).toBe(403);
    const ack = await request(app).post(`/api/alerts/${ev.id}/acknowledge`).set(auth('oper-a'));
    expect(ack.status).toBe(200);
    expect(ack.body).toMatchObject({ status: 'CONFIRMADA', acknowledgedBy: 'oper-a' });
    expect((await request(app).post(`/api/alerts/${ev.id}/acknowledge`).set(auth('admin-b'))).status).toBe(404);
  });
});

describe('Reportes', () => {
  it('operador genera reporte con estadísticas reales', async () => {
    const { app } = await buildTestApp();
    const res = await request(app)
      .post('/api/reports/generate')
      .set(auth('oper-a'))
      .send({ installationId: 'inst-a1', periodStart: NOW - 86_400_000, periodEnd: NOW });
    expect(res.status).toBe(200);
    expect(res.body.report.summary[0]).toMatchObject({ deviceId: 'dev-1', key: 'co_adc' });
    expect(res.body.errors[0]).toMatch(/DEV-2/);
    const list = await request(app).get('/api/reports').set(auth('viewer-a'));
    expect(list.body).toHaveLength(1);
    expect((await request(app).get('/api/reports').set(auth('admin-b'))).body).toHaveLength(0);
  });
});

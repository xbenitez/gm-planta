/**
 * Endpoints administrativos: clientes, instalaciones, dispositivos,
 * reglas de alerta, usuarios por niveles y auditoría.
 * Todos verifican el permiso concreto sobre la organización afectada.
 */
import { Router } from 'express';
import type { AppDeps } from './deps';
import { requireAccess } from '../middleware/authentication';
import { requirePermission, requireSuperadmin } from '../middleware/authorization';
import { assertOrgPermission, canAccessDevice, loadAuthorizedDevice, organizationsWithPermission } from '../services/accessService';
import { UserService } from '../services/userService';
import { attachSensors } from '../services/telemetryService';
import { isValidThingsboardId } from '../services/thingsboardService';
import {
  alertRuleBody,
  createClientBody,
  createDeviceBody,
  createInstallationBody,
  createUserBody,
  idParam,
  membershipBody,
  updateAlertRuleBody,
  updateDeviceBody,
  updateUserBody,
  usersQuery,
} from '../validators/schemas';
import type { Sensor } from '../shared/types';
import type { NewEntity } from '../repositories/dataStore';
import { Errors } from '../utils/errors';
import { z } from 'zod';

export function adminRouter(deps: AppDeps): Router {
  const r = Router();
  const { store, tb } = deps;
  const users = new UserService(store, deps.identity, deps.now);

  const audit = (actorId: string, organizationId: string | null, action: string, target: string | null, details: Record<string, unknown> = {}) =>
    store.appendAudit({ actorId, organizationId, action, target, details, timestamp: deps.now() });

  /* ---------------- Clientes (organizaciones) ---------------- */

  r.post('/clients', requireSuperadmin(), async (req, res) => {
    const ctx = requireAccess(req);
    const body = createClientBody.parse(req.body);
    const org = await store.createOrganization({ name: body.name, status: 'ACTIVO', createdAt: deps.now() });
    await audit(ctx.uid, org.id, 'CLIENTE_CREADO', org.id, { name: org.name });
    res.status(201).json(org);
  });

  r.patch('/clients/:organizationId', requireSuperadmin(), async (req, res) => {
    const ctx = requireAccess(req);
    const id = idParam.parse(req.params.organizationId);
    const body = z.object({ name: z.string().trim().min(2).max(120).optional(), status: z.enum(['ACTIVO', 'INACTIVO']).optional() }).parse(req.body);
    const org = await store.updateOrganization(id, body);
    await audit(ctx.uid, id, 'CLIENTE_ACTUALIZADO', id, body);
    res.json(org);
  });

  /* ---------------- Instalaciones ---------------- */

  r.post('/installations', requirePermission('installations:manage'), async (req, res) => {
    const ctx = requireAccess(req);
    const body = createInstallationBody.parse(req.body);
    if (!(await store.getOrganization(body.organizationId))) throw Errors.notFound('Organización');
    assertOrgPermission(ctx, body.organizationId, 'installations:manage');
    const inst = await store.createInstallation({ ...body, status: 'ACTIVO', createdAt: deps.now() });
    await audit(ctx.uid, body.organizationId, 'INSTALACION_CREADA', inst.id, { name: inst.name });
    res.status(201).json(inst);
  });

  /* ---------------- Dispositivos ---------------- */

  const toSensors = (deviceId: string, organizationId: string, sensors: z.infer<typeof createDeviceBody>['sensors']): NewEntity<Sensor>[] =>
    sensors.map((s, i) => ({ ...s, deviceId, organizationId, order: i }));

  r.get('/thingsboard/devices/:tbDeviceId/keys', requirePermission('devices:manage'), async (req, res) => {
    const tbId = String(req.params.tbDeviceId);
    if (!isValidThingsboardId(tbId)) throw Errors.badRequest('El identificador de ThingsBoard debe ser un UUID.');
    if (!tb.configured) throw Errors.integrationNotConfigured();
    res.json({ keys: await tb.getTimeseriesKeys(tbId) });
  });

  r.post('/devices', requirePermission('devices:manage'), async (req, res) => {
    const ctx = requireAccess(req);
    const body = createDeviceBody.parse(req.body);
    const inst = await store.getInstallation(body.installationId);
    if (!inst || inst.organizationId !== body.organizationId) throw Errors.badRequest('La instalación no pertenece a la organización indicada.');
    assertOrgPermission(ctx, body.organizationId, 'devices:manage');
    const now = deps.now();
    const { sensors, ...rest } = body;
    const device = await store.createDevice({
      ...rest,
      status: rest.thingsboardDeviceId ? 'VINCULADO' : 'PENDIENTE_VINCULACION',
      createdAt: now,
      updatedAt: now,
    });
    await store.replaceSensors(device.id, toSensors(device.id, device.organizationId, sensors));
    await audit(ctx.uid, body.organizationId, 'DISPOSITIVO_CREADO', device.id, { name: device.name });
    res.status(201).json((await attachSensors(store, [device]))[0]);
  });

  r.patch('/devices/:deviceId', requirePermission('devices:manage'), async (req, res) => {
    const ctx = requireAccess(req);
    const device = await loadAuthorizedDevice(store, ctx, idParam.parse(req.params.deviceId), 'devices:manage');
    const body = updateDeviceBody.parse(req.body);
    if (body.installationId && body.installationId !== device.installationId) {
      const inst = await store.getInstallation(body.installationId);
      if (!inst || inst.organizationId !== device.organizationId) throw Errors.badRequest('La instalación no pertenece a la organización del dispositivo.');
    }
    const { sensors, ...rest } = body;
    const patch = { ...rest, updatedAt: deps.now() };
    if (rest.thingsboardDeviceId !== undefined && rest.status === undefined) {
      patch.status = rest.thingsboardDeviceId ? 'VINCULADO' : 'PENDIENTE_VINCULACION';
    }
    const updated = await store.updateDevice(device.id, patch);
    if (sensors) await store.replaceSensors(device.id, toSensors(device.id, device.organizationId, sensors));
    tb.clearCache();
    await audit(ctx.uid, device.organizationId, 'DISPOSITIVO_ACTUALIZADO', device.id, { fields: Object.keys(body) });
    res.json((await attachSensors(store, [updated]))[0]);
  });

  /* ---------------- Reglas de alerta ---------------- */

  r.post('/alert-rules', requirePermission('alerts:configure'), async (req, res) => {
    const ctx = requireAccess(req);
    const body = alertRuleBody.parse(req.body);
    const device = await loadAuthorizedDevice(store, ctx, body.deviceId, 'alerts:configure');
    if (body.telemetryKey) {
      const sensors = await store.listSensors([device.id]);
      if (!sensors.some((s) => s.telemetryKey === body.telemetryKey)) throw Errors.badRequest('La variable no está configurada en el dispositivo.');
    }
    const now = deps.now();
    const rule = await store.createAlertRule({ ...body, organizationId: device.organizationId, createdAt: now, updatedAt: now });
    await audit(ctx.uid, device.organizationId, 'REGLA_CREADA', rule.id, { name: rule.name });
    res.status(201).json(rule);
  });

  r.patch('/alert-rules/:ruleId', requirePermission('alerts:configure'), async (req, res) => {
    const ctx = requireAccess(req);
    const rule = await store.getAlertRule(idParam.parse(req.params.ruleId));
    if (!rule) throw Errors.notFound('Regla de alerta');
    const device = await store.getDevice(rule.deviceId);
    if (!device || !canAccessDevice(ctx, device, 'alerts:configure')) throw Errors.notFound('Regla de alerta');
    const body = updateAlertRuleBody.parse(req.body);
    const next = { ...rule, ...body };
    if (next.condition !== 'NO_DATA' && (next.threshold === null || next.telemetryKey === null)) {
      throw Errors.badRequest('Las reglas por umbral requieren variable y umbral.');
    }
    const updated = await store.updateAlertRule(rule.id, { ...body, updatedAt: deps.now() });
    await audit(ctx.uid, rule.organizationId, 'REGLA_ACTUALIZADA', rule.id, body);
    res.json(updated);
  });

  /* ---------------- Usuarios por niveles ---------------- */

  r.get('/users', requirePermission('users:view'), async (req, res) => {
    const ctx = requireAccess(req);
    const q = usersQuery.parse(req.query);
    res.json(await users.list(ctx, q.organizationId));
  });

  r.post('/users', requirePermission('users:manage'), async (req, res) => {
    const ctx = requireAccess(req);
    const body = createUserBody.parse(req.body);
    res.status(201).json(await users.create(ctx, body));
  });

  r.patch('/users/:uid', requirePermission('users:manage'), async (req, res) => {
    const ctx = requireAccess(req);
    res.json(await users.update(ctx, idParam.parse(req.params.uid), updateUserBody.parse(req.body)));
  });

  r.put('/users/:uid/memberships/:organizationId', requirePermission('users:manage'), async (req, res) => {
    const ctx = requireAccess(req);
    res.json(await users.setMembership(ctx, idParam.parse(req.params.uid), idParam.parse(req.params.organizationId), membershipBody.parse(req.body)));
  });

  r.delete('/users/:uid/memberships/:organizationId', requirePermission('users:manage'), async (req, res) => {
    const ctx = requireAccess(req);
    await users.removeMembership(ctx, idParam.parse(req.params.uid), idParam.parse(req.params.organizationId));
    res.status(204).end();
  });

  r.put('/users/:uid/superadmin', requireSuperadmin(), async (req, res) => {
    const ctx = requireAccess(req);
    const { value } = z.object({ value: z.boolean() }).parse(req.body);
    res.json(await users.setSuperadmin(ctx, idParam.parse(req.params.uid), value));
  });

  /* ---------------- Auditoría ---------------- */

  r.get('/audit', requirePermission('audit:view'), async (req, res) => {
    const ctx = requireAccess(req);
    res.json(await store.listAudit({ organizationIds: organizationsWithPermission(ctx, 'audit:view'), limit: 200 }));
  });

  return r;
}

/**
 * Endpoints del portal (lectura): /me, instalaciones, dispositivos,
 * telemetría, alertas y reportes. Cada endpoint verifica permisos por
 * organización, instalación y dispositivo.
 */
import { Router } from 'express';
import type { AppDeps } from './deps';
import { requireAccess } from '../middleware/authentication';
import { requirePermission } from '../middleware/authorization';
import {
  assertOrgPermission,
  canAccessInstallation,
  effectivePermissions,
  filterByInstallationAccess,
  loadAuthorizedDevice,
  organizationsWithPermission,
} from '../services/accessService';
import { attachSensors, getDeviceHistory, getDeviceOverview } from '../services/telemetryService';
import { buildReportSummary, seriesToCsv, summaryToCsv } from '../services/reportService';
import { alertsQuery, generateReportBody, historyQuery, idParam, latestQuery } from '../validators/schemas';
import type { InstallationOverview, MeResponse } from '../shared/types';
import { Errors } from '../utils/errors';
import { ROLE_DEFINITIONS, assignableRoles, PERMISSION_LABELS } from '../shared/roles';

export function portalRouter(deps: AppDeps): Router {
  const r = Router();
  const { store, tb, config } = deps;

  r.get('/me', async (req, res) => {
    const ctx = requireAccess(req);
    const orgs = await store.listOrganizations(ctx.memberships.map((m) => m.organizationId));
    const perms = effectivePermissions(ctx);
    const body: MeResponse = {
      uid: ctx.uid,
      email: ctx.email,
      displayName: ctx.profile.displayName,
      globalRole: ctx.profile.globalRole,
      memberships: ctx.memberships.map((m) => ({
        organizationId: m.organizationId,
        organizationName: orgs.find((o) => o.id === m.organizationId)?.name ?? '—',
        role: m.role,
        installationIds: m.installationIds,
      })),
      permissionsByOrganization: perms.byOrg,
      permissions: perms.union,
    };
    res.json(body);
  });

  /** Matriz de niveles y permisos (para la UI de administración). */
  r.get('/roles', (req, res) => {
    const ctx = requireAccess(req);
    const actorRoles = ctx.isSuperadmin ? (['SUPERADMIN'] as const) : ctx.memberships.map((m) => m.role);
    const assignable = [...new Set(actorRoles.flatMap((ro) => assignableRoles(ro)))];
    res.json({ roles: Object.values(ROLE_DEFINITIONS), permissionLabels: PERMISSION_LABELS, assignableRoles: assignable });
  });

  r.get('/organizations', requirePermission('installations:view'), async (req, res) => {
    const ctx = requireAccess(req);
    res.json(await store.listOrganizations(organizationsWithPermission(ctx, 'installations:view')));
  });

  r.get('/installations', requirePermission('installations:view'), async (req, res) => {
    const ctx = requireAccess(req);
    const list = await store.listInstallations(organizationsWithPermission(ctx, 'installations:view'));
    res.json(list.filter((i) => canAccessInstallation(ctx, i.organizationId, i.id, 'installations:view')));
  });

  r.get('/installations/:installationId', requirePermission('installations:view'), async (req, res) => {
    const ctx = requireAccess(req);
    const inst = await store.getInstallation(idParam.parse(req.params.installationId));
    if (!inst || !canAccessInstallation(ctx, inst.organizationId, inst.id, 'installations:view')) throw Errors.notFound('Instalación');
    res.json(inst);
  });

  r.get('/installations/:installationId/overview', requirePermission('dashboard:view'), async (req, res) => {
    const ctx = requireAccess(req);
    const inst = await store.getInstallation(idParam.parse(req.params.installationId));
    if (!inst || !canAccessInstallation(ctx, inst.organizationId, inst.id, 'dashboard:view')) throw Errors.notFound('Instalación');
    const devices = await attachSensors(store, await store.listDevices({ organizationIds: [inst.organizationId], installationId: inst.id }));
    const now = deps.now();
    const overviews = await Promise.all(devices.map((d) => getDeviceOverview(tb, d, now)));
    const openAlerts = await store.listAlertEvents({ organizationIds: [inst.organizationId], status: ['ABIERTA', 'CONFIRMADA'], limit: 500 });
    const ts = overviews.map((o) => o.lastTs).filter((t): t is number => t !== null);
    const body: InstallationOverview = {
      installation: inst,
      devices: overviews,
      kpis: {
        registeredDevices: devices.length,
        devicesWithRecentData: overviews.filter((o) => o.freshness === 'RECIENTE').length,
        activeAlerts: openAlerts.filter((a) => a.installationId === inst.id).length,
        lastUpdateTs: ts.length ? Math.max(...ts) : null,
      },
    };
    res.json(body);
  });

  r.get('/devices', requirePermission('devices:view'), async (req, res) => {
    const ctx = requireAccess(req);
    const devices = await store.listDevices({ organizationIds: organizationsWithPermission(ctx, 'devices:view') });
    res.json(await attachSensors(store, filterByInstallationAccess(ctx, devices, 'devices:view')));
  });

  r.get('/devices/:deviceId', requirePermission('devices:view'), async (req, res) => {
    const ctx = requireAccess(req);
    const device = await loadAuthorizedDevice(store, ctx, idParam.parse(req.params.deviceId), 'devices:view');
    const [withSensors] = await attachSensors(store, [device]);
    res.json(withSensors);
  });

  r.get('/devices/:deviceId/keys', requirePermission('devices:view'), async (req, res) => {
    const ctx = requireAccess(req);
    const device = await loadAuthorizedDevice(store, ctx, idParam.parse(req.params.deviceId), 'devices:view');
    const [withSensors] = await attachSensors(store, [device]);
    // Visualizadores solo ven las variables configuradas; administradores ven también las descubiertas.
    let discovered: string[] | null = null;
    if (device.thingsboardDeviceId && canAccessInstallation(ctx, device.organizationId, device.installationId, 'devices:manage')) {
      if (!tb.configured) throw Errors.integrationNotConfigured();
      discovered = await tb.getTimeseriesKeys(device.thingsboardDeviceId);
    }
    res.json({ configured: withSensors.sensors, discovered });
  });

  r.get('/devices/:deviceId/latest', requirePermission('devices:view'), async (req, res) => {
    const ctx = requireAccess(req);
    const q = latestQuery.parse(req.query);
    const device = await loadAuthorizedDevice(store, ctx, idParam.parse(req.params.deviceId), 'devices:view');
    const [withSensors] = await attachSensors(store, [device]);
    if (q.keys) {
      const allowed = new Set(withSensors.sensors.map((s) => s.telemetryKey));
      withSensors.sensors = withSensors.sensors.filter((s) => q.keys!.includes(s.telemetryKey) && allowed.has(s.telemetryKey));
    }
    res.json(await getDeviceOverview(tb, withSensors, deps.now()));
  });

  r.get('/devices/:deviceId/history', requirePermission('history:view'), async (req, res) => {
    const ctx = requireAccess(req);
    const q = historyQuery.parse(req.query);
    const device = await loadAuthorizedDevice(store, ctx, idParam.parse(req.params.deviceId), 'history:view');
    const [withSensors] = await attachSensors(store, [device]);
    const result = await getDeviceHistory(tb, withSensors, q, config, deps.now());
    if (req.query.format === 'csv') {
      if (!canAccessInstallation(ctx, device.organizationId, device.installationId, 'history:export')) throw Errors.forbidden();
      const labels = Object.fromEntries(withSensors.sensors.map((s) => [s.telemetryKey, { label: s.name, unit: s.unit }]));
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${device.name.replace(/[^\w-]+/g, '_')}_historico.csv"`);
      return res.send('﻿' + seriesToCsv(result.series, labels));
    }
    res.json(result);
  });

  /* ---------------- Alertas ---------------- */

  r.get('/alerts', requirePermission('alerts:view'), async (req, res) => {
    const ctx = requireAccess(req);
    const q = alertsQuery.parse(req.query);
    if (q.deviceId) await loadAuthorizedDevice(store, ctx, q.deviceId, 'alerts:view');
    const events = await store.listAlertEvents({
      organizationIds: organizationsWithPermission(ctx, 'alerts:view'),
      deviceId: q.deviceId,
      status: q.status,
      limit: q.limit,
    });
    res.json(filterByInstallationAccess(ctx, events, 'alerts:view'));
  });

  r.post('/alerts/:eventId/acknowledge', requirePermission('alerts:acknowledge'), async (req, res) => {
    const ctx = requireAccess(req);
    const ev = await store.getAlertEvent(idParam.parse(req.params.eventId));
    if (!ev || !canAccessInstallation(ctx, ev.organizationId, ev.installationId, 'alerts:view')) throw Errors.notFound('Evento de alerta');
    if (!canAccessInstallation(ctx, ev.organizationId, ev.installationId, 'alerts:acknowledge')) throw Errors.forbidden();
    if (ev.status !== 'ABIERTA') throw Errors.conflict('ESTADO_INVALIDO', 'La alerta ya fue confirmada o cerrada.');
    const now = deps.now();
    const updated = await store.updateAlertEvent(ev.id, { status: 'CONFIRMADA', acknowledgedAt: now, acknowledgedBy: ctx.uid });
    await store.appendAudit({ actorId: ctx.uid, organizationId: ev.organizationId, action: 'ALERTA_CONFIRMADA', target: ev.id, details: {}, timestamp: now });
    res.json(updated);
  });

  r.get('/alert-rules', requirePermission('alerts:view'), async (req, res) => {
    const ctx = requireAccess(req);
    const rules = await store.listAlertRules({ organizationIds: organizationsWithPermission(ctx, 'alerts:view') });
    const devices = await store.listDevices({ organizationIds: organizationsWithPermission(ctx, 'alerts:view') });
    const allowed = new Set(filterByInstallationAccess(ctx, devices, 'alerts:view').map((d) => d.id));
    res.json(rules.filter((r0) => allowed.has(r0.deviceId)));
  });

  /* ---------------- Reportes ---------------- */

  r.get('/reports', requirePermission('reports:view'), async (req, res) => {
    const ctx = requireAccess(req);
    const reports = await store.listReports({ organizationIds: organizationsWithPermission(ctx, 'reports:view'), limit: 100 });
    res.json(reports.filter((rep) => canAccessInstallation(ctx, rep.organizationId, rep.installationId, 'reports:view')));
  });

  r.post('/reports/generate', requirePermission('reports:generate'), async (req, res) => {
    const ctx = requireAccess(req);
    const body = generateReportBody.parse(req.body);
    const inst = await store.getInstallation(body.installationId);
    if (!inst || !canAccessInstallation(ctx, inst.organizationId, inst.id, 'reports:view')) throw Errors.notFound('Instalación');
    assertOrgPermission(ctx, inst.organizationId, 'reports:generate');
    if (!canAccessInstallation(ctx, inst.organizationId, inst.id, 'reports:generate')) throw Errors.forbidden();
    let devices = await store.listDevices({ organizationIds: [inst.organizationId], installationId: inst.id });
    if (body.deviceId) devices = devices.filter((d) => d.id === body.deviceId);
    if (body.deviceId && devices.length === 0) throw Errors.notFound('Dispositivo');
    const now = deps.now();
    const withSensors = await attachSensors(store, devices);
    const { summary, errors } = await buildReportSummary(tb, withSensors, body.periodStart, body.periodEnd, config, now);
    const alerts = (await store.listAlertEvents({ organizationIds: [inst.organizationId], limit: 500 })).filter(
      (a) => a.installationId === inst.id && a.createdAt >= body.periodStart && a.createdAt <= body.periodEnd && (!body.deviceId || a.deviceId === body.deviceId),
    );
    const report = await store.createReport({
      organizationId: inst.organizationId,
      installationId: inst.id,
      deviceId: body.deviceId ?? null,
      periodStart: body.periodStart,
      periodEnd: body.periodEnd,
      generatedAt: now,
      generatedBy: ctx.uid,
      status: summary.length || !errors.length ? 'GENERADO' : 'ERROR',
      format: 'JSON',
      summary,
    });
    await store.appendAudit({ actorId: ctx.uid, organizationId: inst.organizationId, action: 'REPORTE_GENERADO', target: report.id, details: {}, timestamp: now });
    const org = await store.getOrganization(inst.organizationId);
    if (req.query.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="reporte_${report.id}.csv"`);
      return res.send('﻿' + summaryToCsv(summary));
    }
    res.json({ report, organizationName: org?.name ?? '', installationName: inst.name, alerts, errors });
  });

  return r;
}

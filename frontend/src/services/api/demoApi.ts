/**
 * Cliente DEMO: implementa el mismo contrato que el cliente LIVE, pero con
 * datos SIMULADOS en memoria del navegador. Aplica las mismas reglas de
 * niveles (roles.ts) para que la demostración refleje el control de acceso.
 * No se conecta a Firebase.
 */
import { ROLE_DEFINITIONS, PERMISSION_LABELS, assignableRoles, canAssignRole, roleHasPermission, type Permission, type Role } from '@shared/roles';
import { computeFreshness, computeStats, chooseAggregation, toCsv } from '@shared/telemetry';
import type {
  AlertEvent, AlertRule, AuditLog, Device, DeviceOverview, DeviceWithSensors, HistoryResponse, Installation, ManagedUser, Membership,
  MeResponse, Organization, ReportRecord, Sensor, TelemetryPoint,
} from '@shared/types';
import { ApiError, type GmApi } from './types';
import { generateDeviceToken, isValidDeviceId } from '@shared/ingest';
import { DEMO_DEVICES, DEMO_INSTALLATIONS, DEMO_ORG, DEMO_SENSORS, demoAlertEvents, demoAlertRules, demoSeries } from './demoData';

const delay = (ms = 180) => new Promise((r) => setTimeout(r, ms));
let seq = 1;
const nid = (p: string) => `${p}-${Date.now().toString(36)}-${seq++}`;

export const DEMO_ROLE_KEY = 'gm_demo_role';

interface DemoState {
  organizations: Organization[];
  installations: Installation[];
  devices: Device[];
  sensors: Sensor[];
  rules: AlertRule[];
  events: AlertEvent[];
  reports: ReportRecord[];
  users: Array<{ uid: string; email: string; displayName: string; active: boolean; globalRole: 'SUPERADMIN' | null }>;
  memberships: Membership[];
  audit: AuditLog[];
}

function initialState(): DemoState {
  const now = Date.now();
  const t = Date.UTC(2026, 0, 1);
  const m = (uid: string, role: Role): Membership => ({ id: `${DEMO_ORG.id}_${uid}`, userId: uid, organizationId: DEMO_ORG.id, role, installationIds: null, active: true, email: '', displayName: '', createdAt: t });
  return {
    organizations: [DEMO_ORG],
    installations: [...DEMO_INSTALLATIONS],
    devices: DEMO_DEVICES.map((d) => ({ ...d })),
    sensors: DEMO_SENSORS.map((s) => ({ ...s })),
    rules: demoAlertRules(),
    events: demoAlertEvents(now),
    reports: [],
    users: [
      { uid: 'demo-super', email: 'superadmin@demo.gm', displayName: 'Superadministrador (demo)', active: true, globalRole: 'SUPERADMIN' },
      { uid: 'demo-admin', email: 'admin@demo.gm', displayName: 'Administrador de cliente (demo)', active: true, globalRole: null },
      { uid: 'demo-oper', email: 'operador@demo.gm', displayName: 'Operador (demo)', active: true, globalRole: null },
      { uid: 'demo-viewer', email: 'visualizador@demo.gm', displayName: 'Visualizador (demo)', active: true, globalRole: null },
    ],
    memberships: [m('demo-admin', 'ADMIN_CLIENTE'), m('demo-oper', 'OPERADOR'), m('demo-viewer', 'VISUALIZADOR')],
    audit: [],
  };
}

const ROLE_TO_UID: Record<Role, string> = { SUPERADMIN: 'demo-super', ADMIN_CLIENTE: 'demo-admin', OPERADOR: 'demo-oper', VISUALIZADOR: 'demo-viewer' };

export function createDemoApi(getRole: () => Role | null): GmApi {
  const st = initialState();

  const role = (): Role => {
    const r = getRole();
    if (!r) throw new ApiError(401, 'NO_AUTENTICADO', 'Seleccione un nivel de demostración.');
    return r;
  };
  const uid = () => ROLE_TO_UID[role()];
  const need = (p: Permission) => {
    if (!roleHasPermission(role(), p)) throw new ApiError(403, 'SIN_PERMISOS', 'No tiene permisos para realizar esta acción.');
  };
  const audit = (action: string, target: string | null, details: Record<string, unknown> = {}) =>
    st.audit.unshift({ id: nid('log'), actorId: uid(), organizationId: DEMO_ORG.id, action, target, details, timestamp: Date.now() });

  const withSensors = (d: Device): DeviceWithSensors => ({
    ...d,
    sensors: st.sensors.filter((s) => s.deviceId === d.id).sort((a, b) => a.order - b.order),
    installationName: st.installations.find((i) => i.id === d.installationId)?.name ?? '—',
    organizationName: st.organizations.find((o) => o.id === d.organizationId)?.name ?? '—',
  });
  const device = (id: string) => {
    const d = st.devices.find((x) => x.id === id);
    if (!d) throw new ApiError(404, 'NO_ENCONTRADO', 'Dispositivo no encontrado.');
    return withSensors(d);
  };
  const isDemoLinked = (d: Device) => !!d.credentialId;

  const overview = (d: DeviceWithSensors): DeviceOverview => {
    const now = Date.now();
    const linked = isDemoLinked(d) && d.status !== 'INACTIVO';
    const keys = d.sensors.filter((s) => s.visible).map((s) => s.telemetryKey);
    if (!linked || !keys.length) {
      return { device: d, latest: [], lastTs: null, freshness: linked ? 'SIN_MEDICIONES' : 'NO_CONFIGURADO', error: null };
    }
    const latest = keys.map((key) => {
      const pts = demoSeries(key, now - 3 * 86_400_000, now, now);
      const last = pts[pts.length - 1];
      return { key, ts: last?.ts ?? null, value: last?.value ?? null, raw: last?.raw ?? null };
    });
    const ts = latest.map((l) => l.ts).filter((x): x is number => x !== null);
    const lastTs = ts.length ? Math.max(...ts) : null;
    return {
      device: { ...d, lastSeenAt: lastTs },
      latest,
      lastTs,
      freshness: computeFreshness({ linked, lastTs, expectedIntervalMinutes: d.expectedReportIntervalMinutes, staleFactor: d.staleFactor, now }),
      error: null,
    };
  };

  const history = (id: string, p: { keys: string[]; startTs: number; endTs: number; agg?: string }): HistoryResponse => {
    const d = device(id);
    if (!isDemoLinked(d)) throw new ApiError(409, 'DISPOSITIVO_NO_CONFIGURADO', 'El dispositivo aún no tiene credencial.');
    const now = Date.now();
    const { agg, interval } = p.agg === 'NONE' ? { agg: 'NONE' as const, interval: null } : chooseAggregation(p.startTs, p.endTs);
    const series: Record<string, TelemetryPoint[]> = {};
    for (const k of p.keys) {
      if (!d.sensors.some((s) => s.telemetryKey === k)) continue;
      let pts = demoSeries(k, p.startTs, p.endTs, now);
      if (agg === 'AVG' && interval) {
        const buckets = new Map<number, number[]>();
        for (const pt of pts) {
          const b = Math.floor(pt.ts / interval) * interval;
          buckets.set(b, [...(buckets.get(b) ?? []), pt.value as number]);
        }
        pts = [...buckets.entries()].map(([ts, vs]) => {
          const v = Number((vs.reduce((a, c) => a + c, 0) / vs.length).toFixed(3));
          return { ts: ts + interval / 2, value: v, raw: String(v) };
        });
      }
      series[k] = pts;
    }
    return { deviceId: id, startTs: p.startTs, endTs: p.endTs, agg, interval, series, stats: Object.fromEntries(Object.entries(series).map(([k, v]) => [k, computeStats(v)])) };
  };

  const managed = (u: DemoState['users'][number]): ManagedUser => ({ ...u, memberships: st.memberships.filter((m) => m.userId === u.uid) });

  const api: GmApi = {
    mode: 'demo',
    async getMe(): Promise<MeResponse> {
      await delay(60);
      const r = role();
      const u = st.users.find((x) => x.uid === ROLE_TO_UID[r])!;
      const perms = [...ROLE_DEFINITIONS[r].permissions];
      return {
        uid: u.uid,
        email: u.email,
        displayName: u.displayName,
        globalRole: r === 'SUPERADMIN' ? 'SUPERADMIN' : null,
        memberships: r === 'SUPERADMIN' ? [] : [{ organizationId: DEMO_ORG.id, organizationName: DEMO_ORG.name, role: r, installationIds: null }],
        permissionsByOrganization: { [r === 'SUPERADMIN' ? '*' : DEMO_ORG.id]: perms },
        permissions: perms,
      };
    },
    async getRoles() {
      return { roles: Object.values(ROLE_DEFINITIONS), permissionLabels: PERMISSION_LABELS, assignableRoles: assignableRoles(role()) };
    },
    async listOrganizations() {
      need('installations:view');
      return [...st.organizations];
    },
    async listInstallations() {
      need('installations:view');
      await delay();
      return [...st.installations];
    },
    async getInstallationOverview(id) {
      need('dashboard:view');
      await delay();
      const inst = st.installations.find((i) => i.id === id);
      if (!inst) throw new ApiError(404, 'NO_ENCONTRADO', 'Instalación no encontrada.');
      const devices = st.devices.filter((d) => d.installationId === id).map(withSensors).map(overview);
      const ts = devices.map((d) => d.lastTs).filter((x): x is number => x !== null);
      return {
        installation: inst,
        devices,
        kpis: {
          registeredDevices: devices.length,
          devicesWithRecentData: devices.filter((d) => d.freshness === 'RECIENTE').length,
          activeAlerts: st.events.filter((e) => e.installationId === id && e.status !== 'CERRADA').length,
          lastUpdateTs: ts.length ? Math.max(...ts) : null,
        },
      };
    },
    async listDevices() {
      need('devices:view');
      await delay();
      return st.devices.map(withSensors);
    },
    async getDevice(id) {
      need('devices:view');
      await delay(80);
      return device(id);
    },
    async getDeviceKeys(id) {
      need('devices:view');
      const d = device(id);
      return { configured: d.sensors, discovered: roleHasPermission(role(), 'devices:manage') && isDemoLinked(d) ? d.sensors.map((s) => s.telemetryKey) : null };
    },
    async getLatest(id) {
      need('devices:view');
      await delay(80);
      return overview(device(id));
    },
    async getHistory(id, p) {
      need('history:view');
      await delay();
      return history(id, p);
    },
    async downloadHistoryCsv(id, p) {
      need('history:export');
      const d = device(id);
      const h = history(id, p);
      const rows = Object.entries(h.series).flatMap(([k, pts]) => {
        const s = d.sensors.find((x) => x.telemetryKey === k);
        return pts.map((pt) => ({ timestamp_ms: pt.ts, fecha_utc: new Date(pt.ts).toISOString(), variable: k, etiqueta: s?.name ?? k, unidad: s?.unit ?? '', valor: pt.value, origen: 'SIMULADO' }));
      });
      const csv = '# MODO DEMOSTRACIÓN — DATOS SIMULADOS\n' + toCsv(rows, ['timestamp_ms', 'fecha_utc', 'variable', 'etiqueta', 'unidad', 'valor', 'origen']);
      return new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    },
    async listAlerts(q = {}) {
      need('alerts:view');
      await delay();
      return st.events
        .filter((e) => !q.status || q.status.includes(e.status))
        .filter((e) => !q.deviceId || e.deviceId === q.deviceId)
        .sort((a, b) => b.createdAt - a.createdAt);
    },
    async acknowledgeAlert(id) {
      need('alerts:acknowledge');
      const e = st.events.find((x) => x.id === id);
      if (!e) throw new ApiError(404, 'NO_ENCONTRADO', 'Evento no encontrado.');
      if (e.status !== 'ABIERTA') throw new ApiError(409, 'ESTADO_INVALIDO', 'La alerta ya fue confirmada o cerrada.');
      Object.assign(e, { status: 'CONFIRMADA', acknowledgedAt: Date.now(), acknowledgedBy: uid() });
      audit('ALERTA_CONFIRMADA', id);
      return { ...e };
    },
    async listAlertRules() {
      need('alerts:view');
      return [...st.rules];
    },
    async createAlertRule(r) {
      need('alerts:configure');
      const now = Date.now();
      const rule: AlertRule = { ...r, id: nid('rule'), organizationId: DEMO_ORG.id, createdAt: now, updatedAt: now };
      st.rules.push(rule);
      audit('REGLA_CREADA', rule.id, { name: rule.name });
      return rule;
    },
    async updateAlertRule(id, patch) {
      need('alerts:configure');
      const r = st.rules.find((x) => x.id === id);
      if (!r) throw new ApiError(404, 'NO_ENCONTRADO', 'Regla no encontrada.');
      Object.assign(r, patch, { updatedAt: Date.now() });
      audit('REGLA_ACTUALIZADA', id, patch);
      return { ...r };
    },
    async listReports() {
      need('reports:view');
      return [...st.reports];
    },
    async generateReport(p) {
      need('reports:generate');
      await delay(400);
      const inst = st.installations.find((i) => i.id === p.installationId)!;
      const devices = st.devices.filter((d) => d.installationId === p.installationId && (!p.deviceId || d.id === p.deviceId)).map(withSensors);
      const summary = [];
      const errors: string[] = [];
      for (const d of devices) {
        if (!isDemoLinked(d) || !d.sensors.some((s) => s.visible)) {
          errors.push(`${d.name}: dispositivo no configurado.`);
          continue;
        }
        const h = history(d.id, { keys: d.sensors.filter((s) => s.visible).map((s) => s.telemetryKey), startTs: p.periodStart, endTs: p.periodEnd, agg: 'NONE' });
        for (const s of d.sensors.filter((x) => x.visible))
          summary.push({ deviceId: d.id, deviceName: d.name, key: s.telemetryKey, label: s.name, unit: s.unit, calibrationStatus: s.calibrationStatus, stats: h.stats[s.telemetryKey] ?? computeStats([]) });
      }
      const report: ReportRecord = {
        id: nid('rep'),
        organizationId: DEMO_ORG.id,
        installationId: inst.id,
        deviceId: p.deviceId ?? null,
        periodStart: p.periodStart,
        periodEnd: p.periodEnd,
        generatedAt: Date.now(),
        generatedBy: uid(),
        status: 'GENERADO',
        format: 'JSON',
        summary,
      };
      st.reports.unshift(report);
      audit('REPORTE_GENERADO', report.id);
      const alerts = st.events.filter((e) => e.installationId === inst.id && e.createdAt >= p.periodStart && e.createdAt <= p.periodEnd);
      return { report, organizationName: DEMO_ORG.name, installationName: inst.name, alerts, errors };
    },
    async createClient(name) {
      if (role() !== 'SUPERADMIN') throw new ApiError(403, 'SIN_PERMISOS', 'Solo el Superadministrador puede realizar esta acción.');
      const o: Organization = { id: nid('org'), name, status: 'ACTIVO', createdAt: Date.now() };
      st.organizations.push(o);
      audit('CLIENTE_CREADO', o.id, { name });
      return o;
    },
    async createInstallation(p) {
      need('installations:manage');
      const i: Installation = { ...p, id: nid('inst'), status: 'ACTIVO', createdAt: Date.now() };
      st.installations.push(i);
      audit('INSTALACION_CREADA', i.id, { name: p.name });
      return i;
    },
    async createDevice(p) {
      need('devices:manage');
      const now = Date.now();
      const { sensors, ...rest } = p;
      if (!isValidDeviceId(rest.id)) throw new ApiError(400, 'ID_INVALIDO', 'El ID debe tener 3–40 caracteres: minúsculas, números y guiones.');
      if (st.devices.some((x) => x.id === rest.id)) throw new ApiError(409, 'ID_EXISTENTE', 'Ya existe un dispositivo con ese ID.');
      const d: Device = { ...rest, credentialId: null, authUid: null, status: 'PENDIENTE_VINCULACION', lastSeenAt: null, attributes: {}, createdAt: now, updatedAt: now };
      st.devices.push(d);
      sensors.forEach((s, i) => st.sensors.push({ ...s, id: nid('sen'), deviceId: d.id, organizationId: d.organizationId, order: i }));
      audit('DISPOSITIVO_CREADO', d.id, { name: d.name });
      return withSensors(d);
    },
    async updateDevice(id, p) {
      need('devices:manage');
      const d = st.devices.find((x) => x.id === id);
      if (!d) throw new ApiError(404, 'NO_ENCONTRADO', 'Dispositivo no encontrado.');
      const { sensors, ...rest } = p;
      Object.assign(d, rest, { updatedAt: Date.now() });
      if (sensors) {
        st.sensors = st.sensors.filter((s) => s.deviceId !== id);
        sensors.forEach((s, i) => st.sensors.push({ ...s, id: nid('sen'), deviceId: id, organizationId: d.organizationId, order: i }));
      }
      audit('DISPOSITIVO_ACTUALIZADO', id, { fields: Object.keys(p) });
      return withSensors(d);
    },
    async issueDeviceCredential(id) {
      need('devices:manage');
      const d = st.devices.find((x) => x.id === id);
      if (!d) throw new ApiError(404, 'NO_ENCONTRADO', 'Dispositivo no encontrado.');
      const t = generateDeviceToken((n) => crypto.getRandomValues(new Uint8Array(n)));
      Object.assign(d, { credentialId: t.credentialId, status: 'VINCULADO', updatedAt: Date.now() });
      audit('CREDENCIAL_GENERADA', id);
      return { deviceId: id, credentialId: t.credentialId, token: t.token, firebaseApiKey: 'DEMO-SIN-FIREBASE', firebaseProjectId: 'demo' };
    },
    async revokeDeviceCredential(id) {
      need('devices:manage');
      const d = st.devices.find((x) => x.id === id);
      if (!d) throw new ApiError(404, 'NO_ENCONTRADO', 'Dispositivo no encontrado.');
      Object.assign(d, { credentialId: null, authUid: null, status: 'PENDIENTE_VINCULACION', updatedAt: Date.now() });
      audit('CREDENCIAL_REVOCADA', id);
      return withSensors(d);
    },
    async listUsers() {
      need('users:view');
      await delay();
      return st.users.map(managed);
    },
    async createUser(p) {
      need('users:manage');
      if (!canAssignRole(role(), p.role)) throw new ApiError(403, 'SIN_PERMISOS', 'No puede asignar un nivel igual o superior al suyo.');
      if (st.users.some((u) => u.email === p.email.toLowerCase())) throw new ApiError(409, 'USUARIO_EXISTENTE', 'Ya existe un usuario con ese correo.');
      const u = { uid: nid('user'), email: p.email.toLowerCase(), displayName: p.displayName, active: true, globalRole: p.role === 'SUPERADMIN' ? ('SUPERADMIN' as const) : null };
      st.users.push(u);
      if (p.role !== 'SUPERADMIN')
        st.memberships.push({ id: `${p.organizationId}_${u.uid}`, userId: u.uid, organizationId: p.organizationId, role: p.role, installationIds: p.installationIds, active: true, email: u.email, displayName: u.displayName, createdAt: Date.now() });
      audit('USUARIO_CREADO', u.uid, { email: u.email, role: p.role });
      return { user: managed(u), passwordSetupLink: null };
    },
    async updateUser(targetUid, p) {
      need('users:manage');
      const u = st.users.find((x) => x.uid === targetUid);
      if (!u) throw new ApiError(404, 'NO_ENCONTRADO', 'Usuario no encontrado.');
      if (targetUid === uid()) throw new ApiError(403, 'SIN_PERMISOS', 'No puede modificarse a sí mismo.');
      const ms = st.memberships.filter((m) => m.userId === targetUid);
      if (role() !== 'SUPERADMIN' && (u.globalRole || ms.some((m) => !canAssignRole(role(), m.role))))
        throw new ApiError(403, 'SIN_PERMISOS', 'No puede modificar a este usuario.');
      Object.assign(u, p);
      audit('USUARIO_ACTUALIZADO', targetUid, p);
      return managed(u);
    },
    async setMembership(targetUid, organizationId, p) {
      need('users:manage');
      if (targetUid === uid()) throw new ApiError(403, 'SIN_PERMISOS', 'No puede modificar su propio nivel de acceso.');
      if (!canAssignRole(role(), p.role)) throw new ApiError(403, 'SIN_PERMISOS', 'No puede asignar un nivel igual o superior al suyo.');
      const existing = st.memberships.find((m) => m.userId === targetUid && m.organizationId === organizationId);
      if (existing && !canAssignRole(role(), existing.role)) throw new ApiError(403, 'SIN_PERMISOS', 'No puede modificar a un usuario de nivel igual o superior.');
      const tu = st.users.find((x) => x.uid === targetUid);
      const m: Membership = { id: `${organizationId}_${targetUid}`, userId: targetUid, organizationId, ...p, email: tu?.email ?? '', displayName: tu?.displayName ?? '', createdAt: existing?.createdAt ?? Date.now() };
      st.memberships = [...st.memberships.filter((x) => x !== existing), m];
      audit(existing ? 'NIVEL_ACTUALIZADO' : 'MEMBRESIA_CREADA', targetUid, { before: existing?.role ?? null, after: p.role });
      return m;
    },
    async removeMembership(targetUid, organizationId) {
      need('users:manage');
      const existing = st.memberships.find((m) => m.userId === targetUid && m.organizationId === organizationId);
      if (!existing) throw new ApiError(404, 'NO_ENCONTRADO', 'Membresía no encontrada.');
      if (targetUid === uid() || !canAssignRole(role(), existing.role)) throw new ApiError(403, 'SIN_PERMISOS', 'No puede modificar a este usuario.');
      st.memberships = st.memberships.filter((m) => m !== existing);
      audit('MEMBRESIA_ELIMINADA', targetUid, { role: existing.role });
    },
    async listAudit() {
      need('audit:view');
      return [...st.audit];
    },
  };
  return api;
}

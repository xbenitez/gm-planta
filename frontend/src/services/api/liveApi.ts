/**
 * Cliente LIVE (plan gratuito, sin servidor): Firebase Auth + Firestore.
 *
 * La autorización real la aplican las reglas de Firestore (firestore.rules) en cada
 * lectura y escritura; este cliente solo arma las consultas que esas reglas permiten
 * (filtradas por organización e instalación) y traduce los errores.
 * Si una consulta falla, se propaga el error real (nunca se sustituye por datos simulados).
 */
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, setDoc, updateDoc, where,
  type DocumentData, type Query, type QueryConstraint,
} from 'firebase/firestore';
import { sendPasswordResetEmail } from 'firebase/auth';
import { FirebaseError } from 'firebase/app';
import { PERMISSION_LABELS, ROLE_DEFINITIONS, assignableRoles, canAssignRole, roleLevel, type Role } from '@shared/roles';
import { chooseAggregation, computeFreshness, computeStats, toCsv } from '@shared/telemetry';
import {
  COLLECTIONS, aggregate, daysInRange, deviceEmail, generateDeviceToken, isValidDeviceId, membershipId, readingsToSeries, type DeviceLatest, type Reading,
} from '@shared/ingest';
import type {
  AlertEvent, AlertRule, AuditLog, Device, DeviceOverview, DeviceReportSummary, DeviceWithSensors, HistoryResponse, Installation, ManagedUser,
  Membership, MeResponse, Organization, ReportRecord, Sensor, TelemetrySeries,
} from '@shared/types';
import { firebaseConfig } from '@/config/app';
import { createAuthAccount, getDb, getFirebaseAuth } from '../firebase';
import { ApiError, type DeviceInput, type GmApi, type HistoryParams, type SensorInput } from './types';

const MAX_RANGE_DAYS = 93;

/* ---------------- Utilidades ---------------- */

function translate(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (e instanceof FirebaseError) {
    switch (e.code) {
      case 'permission-denied':
        return new ApiError(403, 'SIN_PERMISOS', 'No tiene permisos para ver o modificar esta información.');
      case 'unavailable':
        return new ApiError(0, 'SIN_CONEXION', 'No fue posible conectar con Firebase. Revise su conexión.');
      case 'not-found':
        return new ApiError(404, 'NO_ENCONTRADO', 'Registro no encontrado.');
      case 'failed-precondition':
        return new ApiError(500, 'INDICE_PENDIENTE', 'La base de datos está preparando un índice. Intente de nuevo en unos minutos.');
      case 'auth/email-already-in-use':
        return new ApiError(409, 'USUARIO_EXISTENTE', 'Ya existe una cuenta con ese correo.');
      case 'auth/operation-not-allowed':
        return new ApiError(500, 'AUTH_DESHABILITADO', 'Active el inicio de sesión con correo y contraseña en Firebase Authentication.');
      default:
        return new ApiError(500, 'ERROR', 'Ocurrió un error al comunicarse con Firebase.');
    }
  }
  return new ApiError(500, 'ERROR', (e as Error)?.message || 'Error inesperado.');
}

async function guard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw translate(e);
  }
}

const millis = (v: unknown): number | null => {
  if (typeof v === 'number') return v;
  if (v && typeof (v as { toMillis?: unknown }).toMillis === 'function') return (v as { toMillis(): number }).toMillis();
  return null;
};

const db = () => getDb();
const uid = () => {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw new ApiError(401, 'NO_AUTENTICADO', 'Debe iniciar sesión.');
  return u.uid;
};

async function all<T>(q: Query<DocumentData>, map: (id: string, d: DocumentData) => T): Promise<T[]> {
  const snap = await getDocs(q);
  return snap.docs.map((d) => map(d.id, d.data()));
}

const asOrg = (id: string, d: DocumentData): Organization => ({ id, name: d.name ?? id, status: d.status ?? 'ACTIVO', createdAt: millis(d.createdAt) ?? 0 });
const asInst = (id: string, d: DocumentData): Installation => ({
  id, organizationId: d.organizationId, name: d.name ?? id, location: d.location ?? '', description: d.description ?? '', status: d.status ?? 'ACTIVO', createdAt: millis(d.createdAt) ?? 0,
});
type DeviceDoc = Device & { sensors: Sensor[]; latest: DeviceLatest | null };
const asDevice = (id: string, d: DocumentData): DeviceDoc => ({
  id,
  organizationId: d.organizationId,
  installationId: d.installationId,
  name: d.name ?? id,
  description: d.description ?? '',
  hardware: d.hardware ?? '',
  credentialId: d.credentialId ?? null,
  authUid: d.authUid ?? null,
  expectedReportIntervalMinutes: d.expectedReportIntervalMinutes ?? null,
  staleFactor: d.staleFactor ?? 2,
  status: d.status ?? 'PENDIENTE_VINCULACION',
  lastSeenAt: millis(d.lastSeenAt),
  attributes: d.attributes ?? {},
  createdAt: millis(d.createdAt) ?? 0,
  updatedAt: millis(d.updatedAt) ?? 0,
  sensors: ((d.sensors ?? []) as Sensor[]).map((s, i) => ({ ...s, id: s.id ?? `${id}-${s.telemetryKey}`, deviceId: id, organizationId: d.organizationId, order: s.order ?? i, widget: s.widget ?? 'value' })),
  latest: d.latest && typeof d.latest === 'object' ? { ts: millis(d.latest.ts) ?? 0, values: d.latest.values ?? {} } : null,
});
const asRule = (id: string, d: DocumentData) => ({ ...(d as AlertRule), id });
const asEvent = (id: string, d: DocumentData) => ({ ...(d as AlertEvent), id });
const asReport = (id: string, d: DocumentData) => ({ ...(d as ReportRecord), id });
const asAudit = (id: string, d: DocumentData) => ({ ...(d as AuditLog), id, timestamp: millis(d.timestamp) ?? 0 });
const asMembership = (id: string, d: DocumentData): Membership => ({
  id, userId: d.userId, organizationId: d.organizationId, role: d.role, installationIds: d.installationIds ?? null, active: d.active !== false,
  email: d.email ?? '', displayName: d.displayName ?? '', createdAt: millis(d.createdAt) ?? 0,
});

const toSensors = (deviceId: string, organizationId: string, sensors: SensorInput[]): Sensor[] =>
  sensors.map((s, i) => ({ ...s, id: `${deviceId}-${s.telemetryKey}`, deviceId, organizationId, order: i }));

/* ---------------- Cliente ---------------- */

export function createLiveApi(): GmApi {
  let me: MeResponse | null = null;
  let meUid: string | null = null;
  const orgNames = new Map<string, string>();
  const instNames = new Map<string, string>();
  /** Días ya cerrados (anteriores a hoy UTC): no cambian, se guardan en memoria. */
  const dayCache = new Map<string, Reading[]>();

  const getMe = async (): Promise<MeResponse> => {
    const u = uid();
    if (me && meUid === u) return me;
    return guard(async () => {
      const auth = getFirebaseAuth();
      const profileSnap = await getDoc(doc(db(), COLLECTIONS.users, u)).catch(() => null);
      const profile = profileSnap?.exists() ? profileSnap.data() : null;
      if (!profile || profile.active !== true)
        throw new ApiError(403, 'SIN_ACCESO', 'Su cuenta no tiene acceso a GM_PLANTA. Solicite acceso a un administrador.');
      const globalRole = profile.globalRole === 'SUPERADMIN' ? 'SUPERADMIN' : null;
      const memberships = globalRole
        ? []
        : (await all(query(collection(db(), COLLECTIONS.memberships), where('userId', '==', u)), asMembership)).filter((m) => m.active);
      const accessMemberships = [];
      for (const m of memberships) {
        const o = await getDoc(doc(db(), COLLECTIONS.organizations, m.organizationId)).catch(() => null);
        const name = o?.exists() ? String(o.data().name ?? m.organizationId) : m.organizationId;
        orgNames.set(m.organizationId, name);
        accessMemberships.push({ organizationId: m.organizationId, organizationName: name, role: m.role, installationIds: m.installationIds });
      }
      const permissionsByOrganization: Record<string, string[]> = globalRole
        ? { '*': [...ROLE_DEFINITIONS.SUPERADMIN.permissions] }
        : Object.fromEntries(memberships.map((m) => [m.organizationId, [...ROLE_DEFINITIONS[m.role].permissions]]));
      me = {
        uid: u,
        email: auth.currentUser?.email ?? profile.email ?? '',
        displayName: profile.displayName ?? auth.currentUser?.displayName ?? '',
        globalRole,
        memberships: accessMemberships,
        permissionsByOrganization,
        permissions: [...new Set(Object.values(permissionsByOrganization).flat())],
      };
      meUid = u;
      return me;
    });
  };

  const isSuper = async () => (await getMe()).globalRole === 'SUPERADMIN';
  const orgRole = async (org: string): Promise<Role | null> => {
    const m = await getMe();
    if (m.globalRole) return 'SUPERADMIN';
    return m.memberships.find((x) => x.organizationId === org)?.role ?? null;
  };
  /** Consultas que las reglas permiten: una por organización (o por instalación si el acceso está restringido). */
  const scoped = async (col: string, extra: QueryConstraint[] = [], minRole: Role = 'VISUALIZADOR', byInstallation = true): Promise<Query<DocumentData>[]> => {
    const m = await getMe();
    const c = collection(db(), col);
    if (m.globalRole) return [query(c, ...extra)];
    const out: Query<DocumentData>[] = [];
    for (const ms of m.memberships) {
      if (roleLevel(ms.role) < roleLevel(minRole)) continue;
      if (ms.installationIds && byInstallation) {
        for (const inst of ms.installationIds) out.push(query(c, where('organizationId', '==', ms.organizationId), where('installationId', '==', inst), ...extra.filter((x) => x.type !== 'orderBy')));
      } else out.push(query(c, where('organizationId', '==', ms.organizationId), ...extra));
    }
    return out;
  };
  const runScoped = async <T extends { id: string }>(qs: Query<DocumentData>[], map: (id: string, d: DocumentData) => T): Promise<T[]> => {
    const res = await Promise.all(qs.map((q) => all(q, map)));
    const seen = new Map<string, T>();
    for (const r of res.flat()) seen.set(r.id, r);
    return [...seen.values()];
  };

  const audit = async (organizationId: string | null, action: string, target: string | null, details: Record<string, unknown> = {}) => {
    try {
      await addDoc(collection(db(), COLLECTIONS.auditLogs), { actorId: uid(), organizationId, action, target, details, timestamp: Date.now() });
    } catch {
      /* La auditoría no debe impedir la operación principal. */
    }
  };

  const loadNames = async () => {
    if (!orgNames.size) for (const o of await api.listOrganizations()) orgNames.set(o.id, o.name);
    if (!instNames.size) for (const i of await api.listInstallations()) instNames.set(i.id, i.name);
  };
  const withNames = (d: DeviceDoc): DeviceWithSensors => {
    const { latest: _l, ...rest } = d;
    return { ...rest, installationName: instNames.get(d.installationId) ?? d.installationId, organizationName: orgNames.get(d.organizationId) ?? d.organizationId };
  };
  const loadDevice = async (id: string): Promise<DeviceDoc> => {
    try {
      const s = await getDoc(doc(db(), COLLECTIONS.devices, id));
      if (!s.exists()) throw new ApiError(404, 'NO_ENCONTRADO', 'El dispositivo no existe o su usuario no tiene acceso a él.');
      return asDevice(s.id, s.data());
    } catch (e) {
      const err = translate(e);
      // Sin permiso = no existe para este usuario.
      throw err.status === 403 ? new ApiError(404, 'NO_ENCONTRADO', 'El dispositivo no existe o su usuario no tiene acceso a él.') : err;
    }
  };
  const overviewOf = (d: DeviceDoc): DeviceOverview => {
    const linked = !!d.credentialId && d.status !== 'INACTIVO';
    const keys = d.sensors.filter((s) => s.visible).map((s) => s.telemetryKey);
    const ts = d.latest?.ts ?? null;
    const latest = keys.map((key) => {
      const raw = d.latest?.values?.[key];
      const value = typeof raw === 'number' && Number.isFinite(raw) ? raw : raw === undefined ? null : Number(raw);
      return { key, ts: raw === undefined ? null : ts, value: value === null || Number.isNaN(value) ? null : value, raw: raw === undefined || raw === null ? null : String(raw) };
    });
    const lastTs = ts ?? d.lastSeenAt;
    return {
      device: withNames(d),
      latest,
      lastTs,
      freshness: computeFreshness({ linked, lastTs, expectedIntervalMinutes: d.expectedReportIntervalMinutes, staleFactor: d.staleFactor, now: Date.now() }),
      error: null,
    };
  };

  const readDays = async (deviceId: string, startTs: number, endTs: number): Promise<Reading[]> => {
    const today = new Date().toISOString().slice(0, 10);
    const days = daysInRange(startTs, endTs);
    const chunks = await Promise.all(
      days.map(async (day) => {
        const key = `${deviceId}/${day}`;
        const cached = dayCache.get(key);
        if (cached) return cached;
        const s = await getDoc(doc(db(), COLLECTIONS.devices, deviceId, COLLECTIONS.days, day));
        const readings = (s.exists() ? (s.data().readings as Reading[]) : []) ?? [];
        if (day < today) dayCache.set(key, readings);
        return readings;
      }),
    );
    return chunks.flat();
  };

  const history = async (id: string, p: HistoryParams): Promise<HistoryResponse> => {
    if (!(p.endTs > p.startTs)) throw new ApiError(400, 'RANGO_INVALIDO', 'El rango de fechas no es válido.');
    if (p.endTs - p.startTs > MAX_RANGE_DAYS * 86_400_000) throw new ApiError(400, 'RANGO_EXCESIVO', `El rango máximo es de ${MAX_RANGE_DAYS} días.`);
    const d = await loadDevice(id);
    const keys = p.keys.filter((k) => d.sensors.some((s) => s.telemetryKey === k));
    const raw = readingsToSeries(await guard(() => readDays(id, p.startTs, p.endTs)), keys, p.startTs, p.endTs);
    const stats = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, computeStats(v)]));
    const choice = p.agg === 'NONE' ? { agg: 'NONE' as const, interval: null } : chooseAggregation(p.startTs, p.endTs);
    const aggName = p.agg === 'MIN' || p.agg === 'MAX' ? p.agg : 'AVG';
    const series: TelemetrySeries =
      choice.agg === 'NONE' || !choice.interval
        ? raw
        : Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, aggregate(v, choice.interval!, aggName)]));
    return { deviceId: id, startTs: p.startTs, endTs: p.endTs, agg: choice.agg === 'NONE' ? 'NONE' : aggName, interval: choice.interval, series, stats };
  };

  const api: GmApi = {
    mode: 'live',
    getMe,
    async getRoles() {
      const m = await getMe();
      const top: Role = m.globalRole ? 'SUPERADMIN' : m.memberships.reduce<Role>((best, x) => (roleLevel(x.role) > roleLevel(best) ? x.role : best), 'VISUALIZADOR');
      return { roles: Object.values(ROLE_DEFINITIONS), permissionLabels: PERMISSION_LABELS, assignableRoles: assignableRoles(top) };
    },
    async listOrganizations() {
      return guard(async () => {
        const m = await getMe();
        const orgs = m.globalRole
          ? await all(collection(db(), COLLECTIONS.organizations), asOrg)
          : (await Promise.all(m.memberships.map(async (x) => {
              const s = await getDoc(doc(db(), COLLECTIONS.organizations, x.organizationId));
              return s.exists() ? asOrg(s.id, s.data()) : null;
            }))).filter((o): o is Organization => !!o);
        for (const o of orgs) orgNames.set(o.id, o.name);
        return orgs.sort((a, b) => a.name.localeCompare(b.name));
      });
    },
    async listInstallations() {
      return guard(async () => {
        const m = await getMe();
        let list: Installation[];
        if (m.globalRole) list = await all(collection(db(), COLLECTIONS.installations), asInst);
        else {
          const parts = await Promise.all(m.memberships.map(async (x) => {
            if (!x.installationIds) return all(query(collection(db(), COLLECTIONS.installations), where('organizationId', '==', x.organizationId)), asInst);
            const docs = await Promise.all(x.installationIds.map((id) => getDoc(doc(db(), COLLECTIONS.installations, id))));
            return docs.filter((s) => s.exists()).map((s) => asInst(s.id, s.data()!));
          }));
          list = parts.flat();
        }
        for (const i of list) instNames.set(i.id, i.name);
        return list.sort((a, b) => a.name.localeCompare(b.name));
      });
    },
    async getInstallationOverview(id) {
      return guard(async () => {
        const s = await getDoc(doc(db(), COLLECTIONS.installations, id));
        if (!s.exists()) throw new ApiError(404, 'NO_ENCONTRADO', 'Instalación no encontrada.');
        const inst = asInst(s.id, s.data());
        await loadNames();
        const devs = await all(
          query(collection(db(), COLLECTIONS.devices), where('organizationId', '==', inst.organizationId), where('installationId', '==', id)),
          asDevice,
        );
        const devices = devs.sort((a, b) => a.name.localeCompare(b.name)).map(overviewOf);
        const alerts = await all(
          query(collection(db(), COLLECTIONS.alertEvents), where('organizationId', '==', inst.organizationId), where('installationId', '==', id), where('status', 'in', ['ABIERTA', 'CONFIRMADA'])),
          asEvent,
        );
        const ts = devices.map((d) => d.lastTs).filter((x): x is number => x !== null);
        return {
          installation: inst,
          devices,
          kpis: {
            registeredDevices: devices.length,
            devicesWithRecentData: devices.filter((d) => d.freshness === 'RECIENTE').length,
            activeAlerts: alerts.length,
            lastUpdateTs: ts.length ? Math.max(...ts) : null,
          },
        };
      });
    },
    async listDevices() {
      return guard(async () => {
        await loadNames();
        const list = await runScoped(await scoped(COLLECTIONS.devices), asDevice);
        return list.sort((a, b) => a.name.localeCompare(b.name)).map(withNames);
      });
    },
    async getDevice(id) {
      await loadNames().catch(() => undefined);
      return withNames(await loadDevice(id));
    },
    async getDeviceKeys(id) {
      const d = await loadDevice(id);
      const canManage = (await getMe()).permissions.includes('devices:manage');
      return { configured: d.sensors, discovered: canManage ? Object.keys(d.latest?.values ?? {}).sort() : null };
    },
    async getLatest(id) {
      await loadNames().catch(() => undefined);
      return overviewOf(await loadDevice(id));
    },
    watchLatest(id, cb, onError) {
      // Los nombres de cliente/instalación deben estar cargados antes de mostrar el dispositivo.
      const names = loadNames().catch(() => undefined);
      return onSnapshot(
        doc(db(), COLLECTIONS.devices, id),
        (s) => {
          if (!s.exists()) return;
          const d = asDevice(s.id, s.data());
          void names.then(() => cb(overviewOf(d)));
        },
        (e) => onError(translate(e)),
      );
    },
    getHistory: (id, p) => history(id, p),
    async downloadHistoryCsv(id, p) {
      const d = await loadDevice(id);
      const h = await history(id, { ...p, agg: 'NONE' });
      const rows = Object.entries(h.series).flatMap(([k, pts]) => {
        const s = d.sensors.find((x) => x.telemetryKey === k);
        return pts.map((pt) => ({
          timestamp_ms: pt.ts, fecha_utc: new Date(pt.ts).toISOString(), dispositivo: d.id, variable: k, etiqueta: s?.name ?? k, unidad: s?.unit ?? '',
          valor: pt.value, calibracion: s?.calibrationStatus ?? 'SIN_CALIBRAR',
        }));
      });
      const csv = toCsv(rows, ['timestamp_ms', 'fecha_utc', 'dispositivo', 'variable', 'etiqueta', 'unidad', 'valor', 'calibracion']);
      void audit(d.organizationId, 'DATOS_EXPORTADOS', id, { keys: p.keys, startTs: p.startTs, endTs: p.endTs });
      return new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    },
    async listAlerts(q = {}) {
      return guard(async () => {
        const list = await runScoped(await scoped(COLLECTIONS.alertEvents, [orderBy('createdAt', 'desc'), limit(300)]), asEvent);
        return list
          .filter((e) => !q.status || q.status.includes(e.status))
          .filter((e) => !q.deviceId || e.deviceId === q.deviceId)
          .sort((a, b) => b.createdAt - a.createdAt);
      });
    },
    async acknowledgeAlert(id) {
      return guard(async () => {
        const ref = doc(db(), COLLECTIONS.alertEvents, id);
        const s = await getDoc(ref);
        if (!s.exists()) throw new ApiError(404, 'NO_ENCONTRADO', 'Evento no encontrado.');
        if (s.data().status !== 'ABIERTA') throw new ApiError(409, 'ESTADO_INVALIDO', 'La alerta ya fue confirmada o cerrada.');
        const patch = { status: 'CONFIRMADA' as const, acknowledgedAt: Date.now(), acknowledgedBy: uid() };
        await updateDoc(ref, patch);
        void audit(s.data().organizationId, 'ALERTA_CONFIRMADA', id);
        return { ...asEvent(s.id, s.data()), ...patch };
      });
    },
    async listAlertRules() {
      return guard(async () => runScoped(await scoped(COLLECTIONS.alertRules, [], 'VISUALIZADOR', false), asRule));
    },
    async createAlertRule(r) {
      return guard(async () => {
        const d = await loadDevice(r.deviceId);
        if (r.telemetryKey && !d.sensors.some((s) => s.telemetryKey === r.telemetryKey)) throw new ApiError(400, 'VARIABLE_INVALIDA', 'La variable no está configurada en el dispositivo.');
        const now = Date.now();
        const data = { ...r, organizationId: d.organizationId, createdAt: now, updatedAt: now };
        const ref = await addDoc(collection(db(), COLLECTIONS.alertRules), data);
        void audit(d.organizationId, 'REGLA_CREADA', ref.id, { name: r.name });
        return { ...data, id: ref.id };
      });
    },
    async updateAlertRule(id, patch) {
      return guard(async () => {
        const ref = doc(db(), COLLECTIONS.alertRules, id);
        const s = await getDoc(ref);
        if (!s.exists()) throw new ApiError(404, 'NO_ENCONTRADO', 'Regla no encontrada.');
        const { deviceId: _d, ...rest } = patch;
        const upd = { ...rest, updatedAt: Date.now() };
        await updateDoc(ref, upd);
        void audit(s.data().organizationId, 'REGLA_ACTUALIZADA', id, rest);
        return { ...asRule(s.id, s.data()), ...upd };
      });
    },
    async listReports() {
      return guard(async () => (await runScoped(await scoped(COLLECTIONS.reports, [orderBy('generatedAt', 'desc'), limit(100)]), asReport)).sort((a, b) => b.generatedAt - a.generatedAt));
    },
    async generateReport(p) {
      return guard(async () => {
        const s = await getDoc(doc(db(), COLLECTIONS.installations, p.installationId));
        if (!s.exists()) throw new ApiError(404, 'NO_ENCONTRADO', 'Instalación no encontrada.');
        const inst = asInst(s.id, s.data());
        await loadNames();
        const devices = (await all(query(collection(db(), COLLECTIONS.devices), where('organizationId', '==', inst.organizationId), where('installationId', '==', inst.id)), asDevice))
          .filter((d) => !p.deviceId || d.id === p.deviceId);
        const summary: DeviceReportSummary[] = [];
        const errors: string[] = [];
        for (const d of devices) {
          // Solo variables visibles: las ocultas (p. ej. cuentas crudas del ADC) no van al reporte.
          const sensors = d.sensors.filter((x) => x.visible);
          if (!d.credentialId || !sensors.length) {
            errors.push(`${d.name}: dispositivo sin token o sin variables visibles.`);
            continue;
          }
          try {
            const h = await history(d.id, { keys: sensors.map((x) => x.telemetryKey), startTs: p.periodStart, endTs: p.periodEnd, agg: 'NONE' });
            for (const x of sensors)
              summary.push({ deviceId: d.id, deviceName: d.name, key: x.telemetryKey, label: x.name, unit: x.unit, calibrationStatus: x.calibrationStatus, stats: h.stats[x.telemetryKey] ?? computeStats([]) });
          } catch (e) {
            errors.push(`${d.name}: ${translate(e).message}`);
          }
        }
        const report: Omit<ReportRecord, 'id'> = {
          organizationId: inst.organizationId, installationId: inst.id, deviceId: p.deviceId ?? null, periodStart: p.periodStart, periodEnd: p.periodEnd,
          generatedAt: Date.now(), generatedBy: uid(), status: 'GENERADO', format: 'JSON', summary,
        };
        const ref = await addDoc(collection(db(), COLLECTIONS.reports), report);
        void audit(inst.organizationId, 'REPORTE_GENERADO', ref.id);
        const alerts = (await api.listAlerts()).filter((e) => e.installationId === inst.id && e.createdAt >= p.periodStart && e.createdAt <= p.periodEnd);
        return { report: { ...report, id: ref.id }, organizationName: orgNames.get(inst.organizationId) ?? inst.organizationId, installationName: inst.name, alerts, errors };
      });
    },

    /* -------- Administración -------- */

    async createClient(name) {
      return guard(async () => {
        const data = { name: name.trim(), status: 'ACTIVO' as const, createdAt: Date.now() };
        const ref = await addDoc(collection(db(), COLLECTIONS.organizations), data);
        orgNames.set(ref.id, data.name);
        void audit(ref.id, 'CLIENTE_CREADO', ref.id, { name: data.name });
        return { ...data, id: ref.id };
      });
    },
    async createInstallation(p) {
      return guard(async () => {
        const data = { ...p, status: 'ACTIVO' as const, createdAt: Date.now() };
        const ref = await addDoc(collection(db(), COLLECTIONS.installations), data);
        instNames.set(ref.id, p.name);
        void audit(p.organizationId, 'INSTALACION_CREADA', ref.id, { name: p.name });
        return { ...data, id: ref.id };
      });
    },
    async createDevice(p: DeviceInput) {
      return guard(async () => {
        if (!(await isSuper())) throw new ApiError(403, 'SIN_PERMISOS', 'Solo el Superadministrador registra dispositivos.');
        if (!isValidDeviceId(p.id)) throw new ApiError(400, 'ID_INVALIDO', 'El ID debe tener 3–40 caracteres: minúsculas, números y guiones.');
        const ref = doc(db(), COLLECTIONS.devices, p.id);
        if ((await getDoc(ref)).exists()) throw new ApiError(409, 'ID_EXISTENTE', 'Ya existe un dispositivo con ese ID.');
        const now = Date.now();
        const { id, sensors, ...rest } = p;
        await setDoc(ref, {
          ...rest, credentialId: null, authUid: null, status: 'PENDIENTE_VINCULACION', lastSeenAt: null, attributes: {},
          sensors: toSensors(id, p.organizationId, sensors), createdAt: now, updatedAt: now,
        });
        void audit(p.organizationId, 'DISPOSITIVO_CREADO', id, { name: p.name });
        await loadNames();
        return withNames(await loadDevice(id));
      });
    },
    async updateDevice(id, p) {
      return guard(async () => {
        const d = await loadDevice(id);
        const { sensors, ...rest } = p;
        await updateDoc(doc(db(), COLLECTIONS.devices, id), { ...rest, ...(sensors ? { sensors: toSensors(id, d.organizationId, sensors) } : {}), updatedAt: Date.now() });
        void audit(d.organizationId, 'DISPOSITIVO_ACTUALIZADO', id, { fields: Object.keys(p) });
        return withNames(await loadDevice(id));
      });
    },
    async issueDeviceCredential(id) {
      return guard(async () => {
        if (!(await isSuper())) throw new ApiError(403, 'SIN_PERMISOS', 'Solo el Superadministrador genera tokens de dispositivos.');
        const d = await loadDevice(id);
        const t = generateDeviceToken((n) => crypto.getRandomValues(new Uint8Array(n)));
        const authUid = await createAuthAccount(deviceEmail(id, t.credentialId), t.secret);
        await updateDoc(doc(db(), COLLECTIONS.devices, id), {
          credentialId: t.credentialId, authUid, status: d.status === 'INACTIVO' ? 'INACTIVO' : 'VINCULADO', updatedAt: Date.now(),
        });
        void audit(d.organizationId, 'TOKEN_GENERADO', id, { credentialId: t.credentialId });
        return { deviceId: id, credentialId: t.credentialId, token: t.token, firebaseApiKey: firebaseConfig.apiKey ?? '', firebaseProjectId: firebaseConfig.projectId ?? '' };
      });
    },
    async revokeDeviceCredential(id) {
      return guard(async () => {
        const d = await loadDevice(id);
        await updateDoc(doc(db(), COLLECTIONS.devices, id), { credentialId: null, authUid: null, status: d.status === 'INACTIVO' ? 'INACTIVO' : 'PENDIENTE_VINCULACION', updatedAt: Date.now() });
        void audit(d.organizationId, 'TOKEN_REVOCADO', id, { credentialId: d.credentialId });
        await loadNames();
        return withNames(await loadDevice(id));
      });
    },
    async listUsers(organizationId) {
      return guard(async () => {
        const m = await getMe();
        if (m.globalRole) {
          const [users, mems] = await Promise.all([
            all(collection(db(), COLLECTIONS.users), (id, d) => ({ id, d })),
            all(collection(db(), COLLECTIONS.memberships), asMembership),
          ]);
          return users
            .map(({ id, d }): ManagedUser => ({
              uid: id, email: d.email ?? '', displayName: d.displayName ?? '', active: d.active !== false, globalRole: d.globalRole === 'SUPERADMIN' ? 'SUPERADMIN' : null,
              memberships: mems.filter((x) => x.userId === id),
            }))
            .filter((u) => !organizationId || u.memberships.some((x) => x.organizationId === organizationId))
            .sort((a, b) => a.email.localeCompare(b.email));
        }
        const orgs = m.memberships.filter((x) => roleLevel(x.role) >= roleLevel('ADMIN_CLIENTE') && (!organizationId || x.organizationId === organizationId));
        const mems = (await Promise.all(orgs.map((o) => all(query(collection(db(), COLLECTIONS.memberships), where('organizationId', '==', o.organizationId)), asMembership)))).flat();
        const byUser = new Map<string, ManagedUser>();
        for (const x of mems) {
          const u = byUser.get(x.userId) ?? { uid: x.userId, email: x.email, displayName: x.displayName, active: true, globalRole: null, memberships: [] };
          u.memberships.push(x);
          u.active = u.memberships.some((y) => y.active);
          byUser.set(x.userId, u);
        }
        return [...byUser.values()].sort((a, b) => a.email.localeCompare(b.email));
      });
    },
    async createUser(p) {
      return guard(async () => {
        const actor = await orgRole(p.organizationId);
        if (!actor || !canAssignRole(actor, p.role)) throw new ApiError(403, 'SIN_PERMISOS', 'No puede asignar un nivel igual o superior al suyo.');
        const email = p.email.trim().toLowerCase();
        let newUid: string;
        try {
          newUid = await createAuthAccount(email, generateDeviceToken((n) => crypto.getRandomValues(new Uint8Array(n))).secret + 'aA1');
        } catch (e) {
          const err = translate(e);
          if (err.code !== 'USUARIO_EXISTENTE' || !(await isSuper())) throw err;
          // Cuenta existente: el superadministrador puede darle acceso a esta organización.
          const found = await all(query(collection(db(), COLLECTIONS.users), where('email', '==', email)), (id) => id);
          if (!found.length) throw new ApiError(409, 'USUARIO_EXISTENTE', 'Ya existe una cuenta con ese correo, pero sin perfil en GM_PLANTA.');
          newUid = found[0];
        }
        const now = Date.now();
        const isSuperRole = p.role === 'SUPERADMIN';
        const profileRef = doc(db(), COLLECTIONS.users, newUid);
        if (!(await getDoc(profileRef).catch(() => null))?.exists()) {
          await setDoc(profileRef, { email, displayName: p.displayName.trim(), globalRole: isSuperRole ? 'SUPERADMIN' : null, active: true, createdInOrg: p.organizationId, createdAt: now });
        } else if (isSuperRole) {
          await updateDoc(profileRef, { globalRole: 'SUPERADMIN' });
        }
        const memberships: Membership[] = [];
        if (!isSuperRole) {
          const ms: Omit<Membership, 'id'> = { userId: newUid, organizationId: p.organizationId, role: p.role, installationIds: p.installationIds, active: true, email, displayName: p.displayName.trim(), createdAt: now };
          await setDoc(doc(db(), COLLECTIONS.memberships, membershipId(p.organizationId, newUid)), ms);
          memberships.push({ ...ms, id: membershipId(p.organizationId, newUid) });
        }
        // El usuario define su contraseña desde el correo que envía Firebase.
        await sendPasswordResetEmail(getFirebaseAuth(), email);
        void audit(p.organizationId, 'USUARIO_CREADO', newUid, { role: p.role });
        return { user: { uid: newUid, email, displayName: p.displayName.trim(), active: true, globalRole: isSuperRole ? 'SUPERADMIN' : null, memberships }, passwordSetupLink: null };
      });
    },
    async updateUser(targetUid, p) {
      return guard(async () => {
        if (targetUid === uid()) throw new ApiError(403, 'SIN_PERMISOS', 'No puede modificarse a sí mismo desde aquí.');
        if (await isSuper()) {
          await updateDoc(doc(db(), COLLECTIONS.users, targetUid), p);
        } else {
          // Un administrador de cliente activa o desactiva el acceso a SUS organizaciones.
          if (p.active === undefined) throw new ApiError(403, 'SIN_PERMISOS', 'Solo el Superadministrador edita perfiles.');
          const users = await api.listUsers();
          const u = users.find((x) => x.uid === targetUid);
          if (!u) throw new ApiError(404, 'NO_ENCONTRADO', 'Usuario no encontrado.');
          for (const m of u.memberships) await updateDoc(doc(db(), COLLECTIONS.memberships, m.id), { active: p.active });
        }
        void audit(null, 'USUARIO_ACTUALIZADO', targetUid, p);
        const list = await api.listUsers();
        const u = list.find((x) => x.uid === targetUid);
        if (!u) throw new ApiError(404, 'NO_ENCONTRADO', 'Usuario no encontrado.');
        return u;
      });
    },
    async setMembership(targetUid, organizationId, p) {
      return guard(async () => {
        if (targetUid === uid()) throw new ApiError(403, 'SIN_PERMISOS', 'No puede modificar su propio nivel de acceso.');
        const actor = await orgRole(organizationId);
        if (!actor || !canAssignRole(actor, p.role)) throw new ApiError(403, 'SIN_PERMISOS', 'No puede asignar un nivel igual o superior al suyo.');
        const ref = doc(db(), COLLECTIONS.memberships, membershipId(organizationId, targetUid));
        const prev = await getDoc(ref).catch(() => null);
        let email = prev?.exists() ? prev.data().email : '';
        let displayName = prev?.exists() ? prev.data().displayName : '';
        if (!email && (await isSuper())) {
          const prof = await getDoc(doc(db(), COLLECTIONS.users, targetUid));
          email = prof.data()?.email ?? '';
          displayName = prof.data()?.displayName ?? '';
        }
        const data: Omit<Membership, 'id'> = {
          userId: targetUid, organizationId, role: p.role, installationIds: p.installationIds, active: p.active, email, displayName,
          createdAt: prev?.exists() ? (millis(prev.data().createdAt) ?? Date.now()) : Date.now(),
        };
        await setDoc(ref, data);
        void audit(organizationId, prev?.exists() ? 'NIVEL_ACTUALIZADO' : 'MEMBRESIA_CREADA', targetUid, { before: prev?.exists() ? prev.data().role : null, after: p.role });
        return { ...data, id: ref.id };
      });
    },
    async removeMembership(targetUid, organizationId) {
      return guard(async () => {
        if (targetUid === uid()) throw new ApiError(403, 'SIN_PERMISOS', 'No puede modificar su propio acceso.');
        await deleteDoc(doc(db(), COLLECTIONS.memberships, membershipId(organizationId, targetUid)));
        void audit(organizationId, 'MEMBRESIA_ELIMINADA', targetUid);
      });
    },
    async listAudit() {
      return guard(async () => {
        const m = await getMe();
        const qs = m.globalRole
          ? [query(collection(db(), COLLECTIONS.auditLogs), orderBy('timestamp', 'desc'), limit(200))]
          : m.memberships
              .filter((x) => roleLevel(x.role) >= roleLevel('ADMIN_CLIENTE'))
              .map((x) => query(collection(db(), COLLECTIONS.auditLogs), where('organizationId', '==', x.organizationId), orderBy('timestamp', 'desc'), limit(200)));
        return (await runScoped(qs, asAudit)).sort((a, b) => b.timestamp - a.timestamp);
      });
    },
  };
  return api;
}

let instance: GmApi | null = null;
/** Instancia única del cliente LIVE (se crea al primer uso). */
export const liveApi: GmApi = new Proxy({} as GmApi, {
  get(_t, prop: keyof GmApi) {
    instance ??= createLiveApi();
    const v = instance[prop];
    return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(instance) : v;
  },
});


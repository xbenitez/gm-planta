/**
 * Implementación de producción del DataStore sobre Firestore (Admin SDK).
 * El Admin SDK ignora las reglas de seguridad: la autorización se aplica
 * en los middlewares del backend antes de llegar aquí.
 */
import type { Firestore, Query, DocumentData } from 'firebase-admin/firestore';
import type { DataStore, NewEntity } from './dataStore';
import type {
  AlertEvent,
  AlertRule,
  AuditLog,
  Device,
  Installation,
  Membership,
  Organization,
  ReportRecord,
  Sensor,
  UserProfile,
} from '../shared/types';
import { Errors } from '../utils/errors';

export const COLLECTIONS = {
  organizations: 'organizations',
  installations: 'installations',
  devices: 'devices',
  sensors: 'sensors',
  users: 'users',
  memberships: 'memberships',
  alertRules: 'alertRules',
  alertEvents: 'alertEvents',
  reports: 'reports',
  auditLogs: 'auditLogs',
} as const;

/** Firestore limita los operadores `in` a 30 valores. */
function chunks<T>(arr: T[], size = 30): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export class FirestoreStore implements DataStore {
  constructor(private readonly db: Firestore) {}

  private async all<T>(q: Query<DocumentData>): Promise<T[]> {
    const snap = await q.get();
    return snap.docs.map((d) => ({ ...(d.data() as object), id: d.id }) as T);
  }

  private async byIn<T>(collection: string, field: string, values: string[] | undefined, extra?: (q: Query) => Query): Promise<T[]> {
    const base = this.db.collection(collection) as Query;
    if (values === undefined) return this.all<T>(extra ? extra(base) : base);
    if (values.length === 0) return [];
    const results = await Promise.all(
      chunks(values).map((c) => {
        const q = base.where(field, 'in', c);
        return this.all<T>(extra ? extra(q) : q);
      }),
    );
    return results.flat();
  }

  private async get<T>(collection: string, id: string): Promise<T | null> {
    const snap = await this.db.collection(collection).doc(id).get();
    return snap.exists ? ({ ...(snap.data() as object), id: snap.id } as T) : null;
  }

  private async create<T extends { id: string }>(collection: string, data: NewEntity<T>): Promise<T> {
    const { id, ...rest } = data as NewEntity<T> & { id?: string };
    const ref = id ? this.db.collection(collection).doc(id) : this.db.collection(collection).doc();
    await ref.set(rest);
    return { ...(rest as object), id: ref.id } as T;
  }

  private async update<T extends { id: string }>(collection: string, id: string, patch: Partial<T>, what: string): Promise<T> {
    const ref = this.db.collection(collection).doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw Errors.notFound(what);
    const { id: _ignored, ...rest } = patch as Partial<T> & { id?: string };
    void _ignored;
    await ref.update(rest as DocumentData);
    return { ...(snap.data() as object), ...(rest as object), id } as T;
  }

  listOrganizations(ids?: string[]) {
    if (ids === undefined) return this.all<Organization>(this.db.collection(COLLECTIONS.organizations));
    return Promise.all(ids.map((id) => this.getOrganization(id))).then((r) => r.filter((x): x is Organization => !!x));
  }
  getOrganization(id: string) {
    return this.get<Organization>(COLLECTIONS.organizations, id);
  }
  createOrganization(data: NewEntity<Organization>) {
    return this.create<Organization>(COLLECTIONS.organizations, data);
  }
  updateOrganization(id: string, patch: Partial<Organization>) {
    return this.update<Organization>(COLLECTIONS.organizations, id, patch, 'Organización');
  }

  listInstallations(organizationIds?: string[]) {
    return this.byIn<Installation>(COLLECTIONS.installations, 'organizationId', organizationIds);
  }
  getInstallation(id: string) {
    return this.get<Installation>(COLLECTIONS.installations, id);
  }
  createInstallation(data: NewEntity<Installation>) {
    return this.create<Installation>(COLLECTIONS.installations, data);
  }
  updateInstallation(id: string, patch: Partial<Installation>) {
    return this.update<Installation>(COLLECTIONS.installations, id, patch, 'Instalación');
  }

  listDevices(filter: { organizationIds?: string[]; installationId?: string } = {}) {
    return this.byIn<Device>(COLLECTIONS.devices, 'organizationId', filter.organizationIds, (q) =>
      filter.installationId ? q.where('installationId', '==', filter.installationId) : q,
    );
  }
  getDevice(id: string) {
    return this.get<Device>(COLLECTIONS.devices, id);
  }
  createDevice(data: NewEntity<Device>) {
    return this.create<Device>(COLLECTIONS.devices, data);
  }
  updateDevice(id: string, patch: Partial<Device>) {
    return this.update<Device>(COLLECTIONS.devices, id, patch, 'Dispositivo');
  }
  async listSensors(deviceIds: string[]) {
    const sensors = await this.byIn<Sensor>(COLLECTIONS.sensors, 'deviceId', deviceIds);
    return sensors.sort((a, b) => a.order - b.order);
  }
  async replaceSensors(deviceId: string, sensors: NewEntity<Sensor>[]) {
    const existing = await this.db.collection(COLLECTIONS.sensors).where('deviceId', '==', deviceId).get();
    const batch = this.db.batch();
    existing.docs.forEach((d) => batch.delete(d.ref));
    const created: Sensor[] = [];
    for (const s of sensors) {
      const { id, ...rest } = s;
      const ref = id ? this.db.collection(COLLECTIONS.sensors).doc(id) : this.db.collection(COLLECTIONS.sensors).doc();
      const data = { ...rest, deviceId };
      batch.set(ref, data);
      created.push({ ...data, id: ref.id } as Sensor);
    }
    await batch.commit();
    return created;
  }

  async getUser(uid: string) {
    const snap = await this.db.collection(COLLECTIONS.users).doc(uid).get();
    return snap.exists ? ({ ...(snap.data() as object), uid } as UserProfile) : null;
  }
  async upsertUser(profile: UserProfile) {
    const { uid, ...rest } = profile;
    await this.db.collection(COLLECTIONS.users).doc(uid).set(rest, { merge: true });
    return profile;
  }
  async listUsers(uids?: string[]) {
    if (uids === undefined) {
      const snap = await this.db.collection(COLLECTIONS.users).get();
      return snap.docs.map((d) => ({ ...(d.data() as object), uid: d.id }) as UserProfile);
    }
    const res = await Promise.all(uids.map((u) => this.getUser(u)));
    return res.filter((u): u is UserProfile => !!u);
  }
  listMembershipsByUser(userId: string) {
    return this.all<Membership>(this.db.collection(COLLECTIONS.memberships).where('userId', '==', userId));
  }
  listMembershipsByOrganization(organizationId: string) {
    return this.all<Membership>(this.db.collection(COLLECTIONS.memberships).where('organizationId', '==', organizationId));
  }
  getMembership(userId: string, organizationId: string) {
    return this.get<Membership>(COLLECTIONS.memberships, `${organizationId}_${userId}`);
  }
  async upsertMembership(data: NewEntity<Membership>) {
    const id = `${data.organizationId}_${data.userId}`;
    const { id: _i, ...rest } = data;
    void _i;
    await this.db.collection(COLLECTIONS.memberships).doc(id).set(rest);
    return { ...rest, id } as Membership;
  }
  async deleteMembership(userId: string, organizationId: string) {
    await this.db.collection(COLLECTIONS.memberships).doc(`${organizationId}_${userId}`).delete();
  }

  listAlertRules(filter: { organizationIds?: string[]; deviceId?: string; enabledOnly?: boolean } = {}) {
    return this.byIn<AlertRule>(COLLECTIONS.alertRules, 'organizationId', filter.organizationIds, (q) => {
      let r = q;
      if (filter.deviceId) r = r.where('deviceId', '==', filter.deviceId);
      if (filter.enabledOnly) r = r.where('enabled', '==', true);
      return r;
    });
  }
  getAlertRule(id: string) {
    return this.get<AlertRule>(COLLECTIONS.alertRules, id);
  }
  createAlertRule(data: NewEntity<AlertRule>) {
    return this.create<AlertRule>(COLLECTIONS.alertRules, data);
  }
  updateAlertRule(id: string, patch: Partial<AlertRule>) {
    return this.update<AlertRule>(COLLECTIONS.alertRules, id, patch, 'Regla de alerta');
  }
  async listAlertEvents(filter: { organizationIds?: string[]; deviceId?: string; status?: AlertEvent['status'][]; limit?: number }) {
    const limit = Math.min(filter.limit ?? 200, 500);
    const events = await this.byIn<AlertEvent>(COLLECTIONS.alertEvents, 'organizationId', filter.organizationIds, (q) => {
      let r = q;
      if (filter.deviceId) r = r.where('deviceId', '==', filter.deviceId);
      return r.orderBy('createdAt', 'desc').limit(limit);
    });
    return events
      .filter((e) => !filter.status || filter.status.includes(e.status))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit);
  }
  getAlertEvent(id: string) {
    return this.get<AlertEvent>(COLLECTIONS.alertEvents, id);
  }
  async findOpenAlertByDedupKey(dedupKey: string) {
    const res = await this.all<AlertEvent>(
      this.db.collection(COLLECTIONS.alertEvents).where('dedupKey', '==', dedupKey).where('status', 'in', ['ABIERTA', 'CONFIRMADA']).limit(1),
    );
    return res[0] ?? null;
  }
  createAlertEvent(data: NewEntity<AlertEvent>) {
    return this.create<AlertEvent>(COLLECTIONS.alertEvents, data);
  }
  updateAlertEvent(id: string, patch: Partial<AlertEvent>) {
    return this.update<AlertEvent>(COLLECTIONS.alertEvents, id, patch, 'Evento de alerta');
  }

  async listReports(filter: { organizationIds?: string[]; limit?: number }) {
    const limit = Math.min(filter.limit ?? 100, 500);
    const r = await this.byIn<ReportRecord>(COLLECTIONS.reports, 'organizationId', filter.organizationIds, (q) =>
      q.orderBy('generatedAt', 'desc').limit(limit),
    );
    return r.sort((a, b) => b.generatedAt - a.generatedAt).slice(0, limit);
  }
  createReport(data: NewEntity<ReportRecord>) {
    return this.create<ReportRecord>(COLLECTIONS.reports, data);
  }

  async appendAudit(entry: NewEntity<AuditLog>) {
    await this.create<AuditLog>(COLLECTIONS.auditLogs, entry);
  }
  async listAudit(filter: { organizationIds?: string[]; limit?: number }) {
    const limit = Math.min(filter.limit ?? 200, 500);
    const r = await this.byIn<AuditLog>(COLLECTIONS.auditLogs, 'organizationId', filter.organizationIds, (q) =>
      q.orderBy('timestamp', 'desc').limit(limit),
    );
    return r.sort((a, b) => b.timestamp - a.timestamp).slice(0, limit);
  }
}

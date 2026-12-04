/**
 * Implementación en memoria del DataStore. Se usa en pruebas automatizadas.
 * No se usa en producción.
 */
import { randomUUID } from 'node:crypto';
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

type WithId = { id: string };

function create<T extends WithId>(map: Map<string, T>, data: NewEntity<T>): T {
  const id = data.id ?? randomUUID();
  const entity = { ...data, id } as T;
  map.set(id, entity);
  return structuredClone(entity);
}

function update<T extends WithId>(map: Map<string, T>, id: string, patch: Partial<T>, what: string): T {
  const cur = map.get(id);
  if (!cur) throw Errors.notFound(what);
  const next = { ...cur, ...patch, id } as T;
  map.set(id, next);
  return structuredClone(next);
}

const clone = <T>(v: T): T => structuredClone(v);

export class MemoryStore implements DataStore {
  organizations = new Map<string, Organization>();
  installations = new Map<string, Installation>();
  devices = new Map<string, Device>();
  sensors = new Map<string, Sensor>();
  users = new Map<string, UserProfile>();
  memberships = new Map<string, Membership>();
  alertRules = new Map<string, AlertRule>();
  alertEvents = new Map<string, AlertEvent>();
  reports = new Map<string, ReportRecord>();
  audit: AuditLog[] = [];

  async listOrganizations(ids?: string[]) {
    return [...this.organizations.values()].filter((o) => !ids || ids.includes(o.id)).map(clone);
  }
  async getOrganization(id: string) {
    const o = this.organizations.get(id);
    return o ? clone(o) : null;
  }
  async createOrganization(data: NewEntity<Organization>) {
    return create(this.organizations, data);
  }
  async updateOrganization(id: string, patch: Partial<Organization>) {
    return update(this.organizations, id, patch, 'Organización');
  }

  async listInstallations(orgIds?: string[]) {
    return [...this.installations.values()].filter((i) => !orgIds || orgIds.includes(i.organizationId)).map(clone);
  }
  async getInstallation(id: string) {
    const i = this.installations.get(id);
    return i ? clone(i) : null;
  }
  async createInstallation(data: NewEntity<Installation>) {
    return create(this.installations, data);
  }
  async updateInstallation(id: string, patch: Partial<Installation>) {
    return update(this.installations, id, patch, 'Instalación');
  }

  async listDevices(filter: { organizationIds?: string[]; installationId?: string } = {}) {
    return [...this.devices.values()]
      .filter((d) => !filter.organizationIds || filter.organizationIds.includes(d.organizationId))
      .filter((d) => !filter.installationId || d.installationId === filter.installationId)
      .map(clone);
  }
  async getDevice(id: string) {
    const d = this.devices.get(id);
    return d ? clone(d) : null;
  }
  async createDevice(data: NewEntity<Device>) {
    return create(this.devices, data);
  }
  async updateDevice(id: string, patch: Partial<Device>) {
    return update(this.devices, id, patch, 'Dispositivo');
  }
  async listSensors(deviceIds: string[]) {
    return [...this.sensors.values()].filter((s) => deviceIds.includes(s.deviceId)).sort((a, b) => a.order - b.order).map(clone);
  }
  async replaceSensors(deviceId: string, sensors: NewEntity<Sensor>[]) {
    for (const [id, s] of this.sensors) if (s.deviceId === deviceId) this.sensors.delete(id);
    return sensors.map((s) => create(this.sensors, { ...s, deviceId }));
  }

  async getUser(uid: string) {
    const u = this.users.get(uid);
    return u ? clone(u) : null;
  }
  async upsertUser(profile: UserProfile) {
    this.users.set(profile.uid, clone(profile));
    return clone(profile);
  }
  async listUsers(uids?: string[]) {
    return [...this.users.values()].filter((u) => !uids || uids.includes(u.uid)).map(clone);
  }
  async listMembershipsByUser(userId: string) {
    return [...this.memberships.values()].filter((m) => m.userId === userId).map(clone);
  }
  async listMembershipsByOrganization(organizationId: string) {
    return [...this.memberships.values()].filter((m) => m.organizationId === organizationId).map(clone);
  }
  async getMembership(userId: string, organizationId: string) {
    const m = this.memberships.get(`${organizationId}_${userId}`);
    return m ? clone(m) : null;
  }
  async upsertMembership(data: NewEntity<Membership>) {
    const id = `${data.organizationId}_${data.userId}`;
    const m = { ...data, id } as Membership;
    this.memberships.set(id, m);
    return clone(m);
  }
  async deleteMembership(userId: string, organizationId: string) {
    this.memberships.delete(`${organizationId}_${userId}`);
  }

  async listAlertRules(filter: { organizationIds?: string[]; deviceId?: string; enabledOnly?: boolean } = {}) {
    return [...this.alertRules.values()]
      .filter((r) => !filter.organizationIds || filter.organizationIds.includes(r.organizationId))
      .filter((r) => !filter.deviceId || r.deviceId === filter.deviceId)
      .filter((r) => !filter.enabledOnly || r.enabled)
      .map(clone);
  }
  async getAlertRule(id: string) {
    const r = this.alertRules.get(id);
    return r ? clone(r) : null;
  }
  async createAlertRule(data: NewEntity<AlertRule>) {
    return create(this.alertRules, data);
  }
  async updateAlertRule(id: string, patch: Partial<AlertRule>) {
    return update(this.alertRules, id, patch, 'Regla de alerta');
  }
  async listAlertEvents(filter: { organizationIds?: string[]; deviceId?: string; status?: AlertEvent['status'][]; limit?: number }) {
    return [...this.alertEvents.values()]
      .filter((e) => !filter.organizationIds || filter.organizationIds.includes(e.organizationId))
      .filter((e) => !filter.deviceId || e.deviceId === filter.deviceId)
      .filter((e) => !filter.status || filter.status.includes(e.status))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, filter.limit ?? 200)
      .map(clone);
  }
  async getAlertEvent(id: string) {
    const e = this.alertEvents.get(id);
    return e ? clone(e) : null;
  }
  async findOpenAlertByDedupKey(dedupKey: string) {
    const e = [...this.alertEvents.values()].find((x) => x.dedupKey === dedupKey && x.status !== 'CERRADA');
    return e ? clone(e) : null;
  }
  async createAlertEvent(data: NewEntity<AlertEvent>) {
    return create(this.alertEvents, data);
  }
  async updateAlertEvent(id: string, patch: Partial<AlertEvent>) {
    return update(this.alertEvents, id, patch, 'Evento de alerta');
  }

  async listReports(filter: { organizationIds?: string[]; limit?: number }) {
    return [...this.reports.values()]
      .filter((r) => !filter.organizationIds || filter.organizationIds.includes(r.organizationId))
      .sort((a, b) => b.generatedAt - a.generatedAt)
      .slice(0, filter.limit ?? 100)
      .map(clone);
  }
  async createReport(data: NewEntity<ReportRecord>) {
    return create(this.reports, data);
  }

  async appendAudit(entry: NewEntity<AuditLog>) {
    this.audit.push({ ...entry, id: entry.id ?? randomUUID() } as AuditLog);
  }
  async listAudit(filter: { organizationIds?: string[]; limit?: number }) {
    return this.audit
      .filter((a) => !filter.organizationIds || (a.organizationId !== null && filter.organizationIds.includes(a.organizationId)))
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, filter.limit ?? 200)
      .map(clone);
  }
}

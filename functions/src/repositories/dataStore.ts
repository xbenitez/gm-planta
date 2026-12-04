/**
 * Contrato de persistencia de GM_PLANTA.
 * Implementaciones:
 *  - FirestoreStore: producción.
 *  - MemoryStore: pruebas automatizadas.
 */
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

export type NewEntity<T extends { id: string }> = Omit<T, 'id'> & { id?: string };

export interface DataStore {
  // Organizaciones
  listOrganizations(ids?: string[]): Promise<Organization[]>;
  getOrganization(id: string): Promise<Organization | null>;
  createOrganization(data: NewEntity<Organization>): Promise<Organization>;
  updateOrganization(id: string, patch: Partial<Organization>): Promise<Organization>;

  // Instalaciones
  listInstallations(organizationIds?: string[]): Promise<Installation[]>;
  getInstallation(id: string): Promise<Installation | null>;
  createInstallation(data: NewEntity<Installation>): Promise<Installation>;
  updateInstallation(id: string, patch: Partial<Installation>): Promise<Installation>;

  // Dispositivos y sensores
  listDevices(filter?: { organizationIds?: string[]; installationId?: string }): Promise<Device[]>;
  getDevice(id: string): Promise<Device | null>;
  createDevice(data: NewEntity<Device>): Promise<Device>;
  updateDevice(id: string, patch: Partial<Device>): Promise<Device>;
  listSensors(deviceIds: string[]): Promise<Sensor[]>;
  replaceSensors(deviceId: string, sensors: NewEntity<Sensor>[]): Promise<Sensor[]>;

  // Usuarios y membresías
  getUser(uid: string): Promise<UserProfile | null>;
  upsertUser(profile: UserProfile): Promise<UserProfile>;
  listUsers(uids?: string[]): Promise<UserProfile[]>;
  listMembershipsByUser(userId: string): Promise<Membership[]>;
  listMembershipsByOrganization(organizationId: string): Promise<Membership[]>;
  getMembership(userId: string, organizationId: string): Promise<Membership | null>;
  upsertMembership(data: NewEntity<Membership>): Promise<Membership>;
  deleteMembership(userId: string, organizationId: string): Promise<void>;

  // Alertas
  listAlertRules(filter?: { organizationIds?: string[]; deviceId?: string; enabledOnly?: boolean }): Promise<AlertRule[]>;
  getAlertRule(id: string): Promise<AlertRule | null>;
  createAlertRule(data: NewEntity<AlertRule>): Promise<AlertRule>;
  updateAlertRule(id: string, patch: Partial<AlertRule>): Promise<AlertRule>;
  listAlertEvents(filter: { organizationIds?: string[]; deviceId?: string; status?: AlertEvent['status'][]; limit?: number }): Promise<AlertEvent[]>;
  getAlertEvent(id: string): Promise<AlertEvent | null>;
  findOpenAlertByDedupKey(dedupKey: string): Promise<AlertEvent | null>;
  createAlertEvent(data: NewEntity<AlertEvent>): Promise<AlertEvent>;
  updateAlertEvent(id: string, patch: Partial<AlertEvent>): Promise<AlertEvent>;

  // Reportes
  listReports(filter: { organizationIds?: string[]; limit?: number }): Promise<ReportRecord[]>;
  createReport(data: NewEntity<ReportRecord>): Promise<ReportRecord>;

  // Auditoría
  appendAudit(entry: NewEntity<AuditLog>): Promise<void>;
  listAudit(filter: { organizationIds?: string[]; limit?: number }): Promise<AuditLog[]>;
}

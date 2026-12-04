/**
 * Contrato de acceso a datos. Dos implementaciones:
 *  - liveApi: Firebase (Auth + Firestore) protegido por las reglas de seguridad.
 *  - demoApi: datos simulados locales, claramente identificados.
 */
import type {
  AlertEvent, AlertRule, AuditLog, DeviceOverview, DeviceWithSensors, HistoryResponse, Installation, InstallationOverview,
  ManagedUser, Membership, MeResponse, Organization, ReportRecord, DeviceReportSummary, Sensor,
} from '@shared/types';
import type { Permission, Role, RoleDefinition } from '@shared/roles';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface HistoryParams {
  keys: string[];
  startTs: number;
  endTs: number;
  agg?: 'AUTO' | 'NONE' | 'AVG' | 'MIN' | 'MAX';
}

export interface RolesInfo {
  roles: RoleDefinition[];
  permissionLabels: Record<Permission, string>;
  assignableRoles: Role[];
}

export type SensorInput = Omit<Sensor, 'id' | 'deviceId' | 'organizationId' | 'order'>;

export interface DeviceInput {
  /** ID del dispositivo (lo usa el firmware). Solo al crear; no se puede cambiar. */
  id: string;
  organizationId: string;
  installationId: string;
  name: string;
  description: string;
  hardware: string;
  expectedReportIntervalMinutes: number | null;
  staleFactor: number;
  sensors: SensorInput[];
}

export interface AlertRuleInput {
  deviceId: string;
  telemetryKey: string | null;
  name: string;
  condition: AlertRule['condition'];
  threshold: number | null;
  severity: AlertRule['severity'];
  persistenceSamples: number;
  notifyEmail: boolean;
  enabled: boolean;
}

export interface GenerateReportResult {
  report: ReportRecord & { summary: DeviceReportSummary[] };
  organizationName: string;
  installationName: string;
  alerts: AlertEvent[];
  errors: string[];
}

export interface DeviceCredential {
  deviceId: string;
  credentialId: string;
  /** "<credentialId>.<secreto>" — se copia en secrets.h del firmware. */
  token: string;
  firebaseApiKey: string;
  firebaseProjectId: string;
}

export interface GmApi {
  readonly mode: 'demo' | 'live';
  getMe(): Promise<MeResponse>;
  getRoles(): Promise<RolesInfo>;
  listOrganizations(): Promise<Organization[]>;
  listInstallations(): Promise<Installation[]>;
  getInstallationOverview(id: string): Promise<InstallationOverview>;
  listDevices(): Promise<DeviceWithSensors[]>;
  getDevice(id: string): Promise<DeviceWithSensors>;
  getDeviceKeys(id: string): Promise<{ configured: Sensor[]; discovered: string[] | null }>;
  getLatest(id: string): Promise<DeviceOverview>;
  getHistory(id: string, p: HistoryParams): Promise<HistoryResponse>;
  downloadHistoryCsv(id: string, p: HistoryParams): Promise<Blob>;
  listAlerts(q?: { status?: AlertEvent['status'][]; deviceId?: string }): Promise<AlertEvent[]>;
  acknowledgeAlert(id: string): Promise<AlertEvent>;
  listAlertRules(): Promise<AlertRule[]>;
  createAlertRule(r: AlertRuleInput): Promise<AlertRule>;
  updateAlertRule(id: string, patch: Partial<AlertRuleInput>): Promise<AlertRule>;
  listReports(): Promise<ReportRecord[]>;
  generateReport(p: { installationId: string; deviceId?: string; periodStart: number; periodEnd: number }): Promise<GenerateReportResult>;
  // Administración
  createClient(name: string): Promise<Organization>;
  createInstallation(p: { organizationId: string; name: string; location: string; description: string }): Promise<Installation>;
  createDevice(p: DeviceInput): Promise<DeviceWithSensors>;
  updateDevice(id: string, p: Partial<Omit<DeviceInput, 'organizationId' | 'id'>> & { status?: DeviceWithSensors['status'] }): Promise<DeviceWithSensors>;
  /**
   * Genera una credencial nueva (token) para el dispositivo. La anterior deja de funcionar.
   * El token solo se devuelve aquí: no se guarda en la plataforma.
   */
  issueDeviceCredential(id: string): Promise<DeviceCredential>;
  /** Revoca la credencial vigente (el dispositivo deja de poder enviar datos). */
  revokeDeviceCredential(id: string): Promise<DeviceWithSensors>;
  /** Suscripción en tiempo real a los últimos valores de un dispositivo. Devuelve la función para cancelar. */
  watchLatest?(id: string, cb: (o: DeviceOverview) => void, onError: (e: Error) => void): () => void;
  listUsers(organizationId?: string): Promise<ManagedUser[]>;
  createUser(p: { email: string; displayName: string; organizationId: string; role: Role; installationIds: string[] | null }): Promise<{ user: ManagedUser; passwordSetupLink: string | null }>;
  updateUser(uid: string, p: { displayName?: string; active?: boolean }): Promise<ManagedUser>;
  setMembership(uid: string, organizationId: string, p: { role: Role; installationIds: string[] | null; active: boolean }): Promise<Membership>;
  removeMembership(uid: string, organizationId: string): Promise<void>;
  listAudit(): Promise<AuditLog[]>;
}

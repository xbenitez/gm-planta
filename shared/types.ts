/**
 * Tipos de dominio compartidos entre el frontend, las reglas/herramientas y las tareas programadas.
 * Todas las marcas de tiempo se representan en milisegundos UTC (epoch ms).
 */
import type { Role } from './roles';

export type EntityStatus = 'ACTIVO' | 'INACTIVO';

export type DeviceLinkStatus = 'PENDIENTE_VINCULACION' | 'VINCULADO' | 'INACTIVO';

export type CalibrationStatus = 'SIN_CALIBRAR' | 'CALIBRADO' | 'NO_APLICA';

export interface Organization {
  id: string;
  name: string;
  status: EntityStatus;
  createdAt: number;
}

export interface Installation {
  id: string;
  organizationId: string;
  name: string;
  location: string;
  description: string;
  status: EntityStatus;
  createdAt: number;
}

export interface Device {
  id: string;
  organizationId: string;
  installationId: string;
  /**
   * Credencial del dispositivo (generada por la plataforma). null = aún sin credencial.
   * El secreto nunca se guarda: solo se muestra una vez al generarlo.
   */
  credentialId: string | null;
  /** UID de Firebase Auth asociado a la credencial vigente (solo esa cuenta puede escribir datos). */
  authUid: string | null;
  name: string;
  description: string;
  hardware: string;
  /** null cuando la frecuencia aún no se ha verificado en el firmware. */
  expectedReportIntervalMinutes: number | null;
  /** Factor para considerar datos atrasados (por defecto 2 × intervalo). */
  staleFactor: number;
  status: DeviceLinkStatus;
  /** Última vez que el dispositivo escribió datos (hora del servidor). */
  lastSeenAt: number | null;
  /** Atributos que reporta el propio dispositivo (firmware, RSSI, IP, uptime, diagnósticos). */
  attributes: Record<string, string | number | boolean>;
  createdAt: number;
  updatedAt: number;
}

export type SensorWidget = 'gauge' | 'value' | 'chart';

export interface Sensor {
  id: string;
  deviceId: string;
  organizationId: string;
  telemetryKey: string;
  name: string;
  variable: string;
  channel: string;
  description: string;
  unit: string;
  calibrationStatus: CalibrationStatus;
  minDisplay: number | null;
  maxDisplay: number | null;
  visible: boolean;
  /** Widget preferido en el dashboard del dispositivo. */
  widget: SensorWidget;
  order: number;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  /** Solo SUPERADMIN es un rol global. */
  globalRole: 'SUPERADMIN' | null;
  active: boolean;
  createdAt: number;
}

export interface Membership {
  id: string;
  userId: string;
  organizationId: string;
  role: Role;
  /** null = todas las instalaciones de la organización. */
  installationIds: string[] | null;
  active: boolean;
  /** Copia del correo y nombre para que los administradores listen miembros sin leer perfiles ajenos. */
  email: string;
  displayName: string;
  createdAt: number;
}

export type AlertCondition = 'GT' | 'GTE' | 'LT' | 'LTE' | 'NO_DATA';
export type AlertSeverity = 'INFO' | 'ADVERTENCIA' | 'CRITICA';
export type AlertType = 'UMBRAL' | 'SIN_DATOS' | 'INTEGRACION' | 'TENDENCIA';

export interface AlertRule {
  id: string;
  organizationId: string;
  deviceId: string;
  /** null para reglas de ausencia de datos a nivel de dispositivo. */
  telemetryKey: string | null;
  name: string;
  condition: AlertCondition;
  /** Umbral numérico (para NO_DATA: minutos sin datos; null = usar ventana del dispositivo). */
  threshold: number | null;
  severity: AlertSeverity;
  /** Número de lecturas consecutivas que deben cumplir la condición. */
  persistenceSamples: number;
  notifyEmail: boolean;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AlertEvent {
  id: string;
  organizationId: string;
  installationId: string;
  deviceId: string;
  ruleId: string | null;
  type: AlertType;
  telemetryKey: string | null;
  severity: AlertSeverity;
  value: number | null;
  /** Lectura sin calibración: el valor no representa una magnitud física validada. */
  uncalibrated: boolean;
  message: string;
  /** Clave de deduplicación: una sola alerta abierta por condición. */
  dedupKey: string;
  status: 'ABIERTA' | 'CONFIRMADA' | 'CERRADA';
  createdAt: number;
  lastSeenAt: number;
  acknowledgedAt: number | null;
  acknowledgedBy: string | null;
  closedAt: number | null;
  /** Estado real del envío de notificación (nunca se simula un envío). */
  notificationStatus: 'NO_SOLICITADA' | 'PENDIENTE_PROVEEDOR' | 'ENVIADA' | 'ERROR';
}

export interface ReportRecord {
  id: string;
  organizationId: string;
  installationId: string;
  deviceId: string | null;
  periodStart: number;
  periodEnd: number;
  generatedAt: number;
  generatedBy: string;
  status: 'GENERADO' | 'ERROR';
  format: 'CSV' | 'PDF' | 'JSON';
  summary: DeviceReportSummary[];
}

export interface AuditLog {
  id: string;
  actorId: string;
  organizationId: string | null;
  action: string;
  target: string | null;
  details: Record<string, unknown>;
  timestamp: number;
}

/* ===================== Telemetría ===================== */

export interface TelemetryPoint {
  ts: number;
  value: number | null;
  /** Valor original tal como lo envió el dispositivo (útil cuando no es numérico). */
  raw: string | null;
}

export type TelemetrySeries = Record<string, TelemetryPoint[]>;

export interface LatestValue {
  key: string;
  ts: number | null;
  value: number | null;
  raw: string | null;
}

export type FreshnessStatus =
  | 'RECIENTE'
  | 'ATRASADO'
  | 'SIN_MEDICIONES'
  | 'ERROR_CONSULTA'
  | 'DESCONOCIDO'
  | 'NO_CONFIGURADO';

export interface SeriesStats {
  count: number;
  last: number | null;
  lastTs: number | null;
  avg: number | null;
  min: number | null;
  max: number | null;
  /** Variación respecto a la medición anterior (último - penúltimo). */
  delta: number | null;
  /** true si hay menos muestras que el mínimo para estadísticas confiables. */
  insufficient: boolean;
}

export interface DeviceReportSummary {
  deviceId: string;
  deviceName: string;
  key: string;
  label: string;
  unit: string;
  calibrationStatus: CalibrationStatus;
  stats: SeriesStats;
}

/* ===================== Contratos de API ===================== */

export interface AccessMembership {
  organizationId: string;
  organizationName: string;
  role: Role;
  installationIds: string[] | null;
}

export interface MeResponse {
  uid: string;
  email: string;
  displayName: string;
  globalRole: 'SUPERADMIN' | null;
  memberships: AccessMembership[];
  /** Permisos efectivos por organización (calculados en el servidor). */
  permissionsByOrganization: Record<string, string[]>;
  /** Permisos globales (unión), útil para mostrar menús. */
  permissions: string[];
}

export interface DeviceWithSensors extends Device {
  sensors: Sensor[];
  installationName: string;
  organizationName: string;
}

export interface DeviceOverview {
  device: DeviceWithSensors;
  latest: LatestValue[];
  lastTs: number | null;
  freshness: FreshnessStatus;
  error: string | null;
}

export interface InstallationOverview {
  installation: Installation;
  devices: DeviceOverview[];
  kpis: {
    registeredDevices: number;
    devicesWithRecentData: number;
    activeAlerts: number;
    lastUpdateTs: number | null;
  };
}

export interface HistoryResponse {
  deviceId: string;
  startTs: number;
  endTs: number;
  agg: Aggregation;
  interval: number | null;
  series: TelemetrySeries;
  stats: Record<string, SeriesStats>;
}

export type Aggregation = 'NONE' | 'AVG' | 'MIN' | 'MAX' | 'SUM' | 'COUNT';

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
}

export interface ManagedUser {
  uid: string;
  email: string;
  displayName: string;
  active: boolean;
  globalRole: 'SUPERADMIN' | null;
  memberships: Membership[];
}

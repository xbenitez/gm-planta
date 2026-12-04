/**
 * Validación de entradas con zod. Todos los endpoints validan
 * parámetros, cuerpos, rangos de fechas y cantidades máximas.
 */
import { z } from 'zod';
import { ROLES } from '../shared/roles';

const id = z.string().trim().min(1).max(128).regex(/^[\w-]+$/, 'identificador inválido');
const text = (max: number) => z.string().trim().max(max);
const tbId = z
  .string()
  .trim()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'debe ser un UUID de ThingsBoard');
const telemetryKey = z.string().trim().regex(/^[\w.\-:]{1,100}$/, 'clave de telemetría inválida');

export const idParam = id;

export const historyQuery = z
  .object({
    keys: z
      .string()
      .min(1)
      .transform((s) => s.split(',').map((k) => k.trim()).filter(Boolean))
      .pipe(z.array(telemetryKey).min(1).max(10)),
    startTs: z.coerce.number().int().positive(),
    endTs: z.coerce.number().int().positive(),
    agg: z.enum(['NONE', 'AVG', 'MIN', 'MAX', 'SUM', 'COUNT', 'AUTO']).default('AUTO'),
    interval: z.coerce.number().int().min(60_000).optional(),
    limit: z.coerce.number().int().min(1).max(50_000).optional(),
  })
  .refine((q) => q.endTs > q.startTs, { message: 'endTs debe ser posterior a startTs', path: ['endTs'] });

export const latestQuery = z.object({
  keys: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(',').map((k) => k.trim()).filter(Boolean) : undefined))
    .pipe(z.array(telemetryKey).max(20).optional()),
});

export const createClientBody = z.object({
  name: text(120).min(2),
});

export const createInstallationBody = z.object({
  organizationId: id,
  name: text(120).min(2),
  location: text(200).default(''),
  description: text(500).default(''),
});

export const sensorInput = z.object({
  telemetryKey,
  name: text(80).min(1),
  variable: text(80).default(''),
  channel: text(40).default(''),
  description: text(300).default(''),
  unit: text(30).default(''),
  calibrationStatus: z.enum(['SIN_CALIBRAR', 'CALIBRADO', 'NO_APLICA']).default('SIN_CALIBRAR'),
  minDisplay: z.number().finite().nullable().default(null),
  maxDisplay: z.number().finite().nullable().default(null),
  visible: z.boolean().default(true),
});

export const createDeviceBody = z.object({
  organizationId: id,
  installationId: id,
  name: text(80).min(1),
  description: text(500).default(''),
  hardware: text(300).default(''),
  thingsboardDeviceId: tbId.nullable().default(null),
  expectedReportIntervalMinutes: z.number().int().min(1).max(10_080).nullable().default(null),
  staleFactor: z.number().min(1).max(10).default(2),
  sensors: z.array(sensorInput).max(32).default([]),
});

export const updateDeviceBody = createDeviceBody
  .omit({ organizationId: true })
  .partial()
  .extend({ status: z.enum(['PENDIENTE_VINCULACION', 'VINCULADO', 'INACTIVO']).optional() });

export const alertRuleBody = z
  .object({
    organizationId: id.optional(),
    deviceId: id,
    telemetryKey: telemetryKey.nullable().default(null),
    name: text(120).min(1),
    condition: z.enum(['GT', 'GTE', 'LT', 'LTE', 'NO_DATA']),
    threshold: z.number().finite().nullable().default(null),
    severity: z.enum(['INFO', 'ADVERTENCIA', 'CRITICA']).default('ADVERTENCIA'),
    persistenceSamples: z.number().int().min(1).max(20).default(1),
    notifyEmail: z.boolean().default(false),
    enabled: z.boolean().default(true),
  })
  .refine((r) => r.condition === 'NO_DATA' || (r.telemetryKey !== null && r.threshold !== null), {
    message: 'Las reglas por umbral requieren variable y umbral',
    path: ['threshold'],
  });

export const updateAlertRuleBody = z.object({
  name: text(120).min(1).optional(),
  condition: z.enum(['GT', 'GTE', 'LT', 'LTE', 'NO_DATA']).optional(),
  threshold: z.number().finite().nullable().optional(),
  severity: z.enum(['INFO', 'ADVERTENCIA', 'CRITICA']).optional(),
  persistenceSamples: z.number().int().min(1).max(20).optional(),
  notifyEmail: z.boolean().optional(),
  enabled: z.boolean().optional(),
});

export const alertsQuery = z.object({
  status: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(',') : undefined))
    .pipe(z.array(z.enum(['ABIERTA', 'CONFIRMADA', 'CERRADA'])).optional()),
  deviceId: id.optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

export const generateReportBody = z
  .object({
    installationId: id,
    deviceId: id.optional(),
    periodStart: z.number().int().positive(),
    periodEnd: z.number().int().positive(),
  })
  .refine((r) => r.periodEnd > r.periodStart, { message: 'periodEnd debe ser posterior a periodStart', path: ['periodEnd'] });

/* ---------- Usuarios por niveles ---------- */

export const createUserBody = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  displayName: text(120).min(2),
  organizationId: id,
  role: z.enum(ROLES),
  installationIds: z.array(id).max(100).nullable().default(null),
});

export const updateUserBody = z.object({
  displayName: text(120).min(2).optional(),
  active: z.boolean().optional(),
});

export const membershipBody = z.object({
  role: z.enum(ROLES),
  installationIds: z.array(id).max(100).nullable().default(null),
  active: z.boolean().default(true),
});

export const usersQuery = z.object({
  organizationId: id.optional(),
});

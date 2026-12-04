/**
 * Modelo de niveles de acceso de GM_PLANTA.
 *
 * Este archivo es la ÚNICA fuente de verdad de roles y permisos.
 * Lo usan:
 *   - el backend (middleware de autorización, en cada endpoint),
 *   - el frontend (menús, rutas y botones visibles por nivel).
 *
 * El frontend solo usa estos datos para ocultar opciones; la decisión
 * real siempre la toma el backend.
 *
 * Para agregar un nivel nuevo: añadirlo a ROLES, definir su nivel numérico
 * y su lista de permisos en ROLE_DEFINITIONS. No hace falta tocar componentes.
 */

export const PERMISSIONS = [
  'dashboard:view',
  'devices:view',
  'history:view',
  'history:export',
  'alerts:view',
  'alerts:acknowledge',
  'alerts:configure',
  'reports:view',
  'reports:generate',
  'installations:view',
  'installations:manage',
  'devices:manage',
  'users:view',
  'users:manage',
  'clients:manage',
  'integrations:manage',
  'audit:view',
  'settings:view',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLES = ['SUPERADMIN', 'ADMIN_CLIENTE', 'OPERADOR', 'VISUALIZADOR'] as const;
export type Role = (typeof ROLES)[number];

export interface RoleDefinition {
  role: Role;
  /** Nivel jerárquico: mayor número = más privilegios. */
  level: number;
  label: string;
  description: string;
  /** true si el rol es global (no ligado a una organización). */
  global: boolean;
  permissions: readonly Permission[];
}

const VIEWER_PERMISSIONS: Permission[] = [
  'dashboard:view',
  'devices:view',
  'history:view',
  'history:export',
  'alerts:view',
  'reports:view',
  'installations:view',
  'settings:view',
];

const OPERATOR_PERMISSIONS: Permission[] = [
  ...VIEWER_PERMISSIONS,
  'alerts:acknowledge',
  'reports:generate',
];

const CLIENT_ADMIN_PERMISSIONS: Permission[] = [
  ...OPERATOR_PERMISSIONS,
  'alerts:configure',
  'users:view',
  'users:manage',
  'audit:view',
];

export const ROLE_DEFINITIONS: Record<Role, RoleDefinition> = {
  SUPERADMIN: {
    role: 'SUPERADMIN',
    level: 100,
    label: 'Superadministrador',
    description:
      'Administrador general de GM_PLANTA. Gestiona clientes, instalaciones, dispositivos, integraciones y usuarios de todas las organizaciones.',
    global: true,
    permissions: PERMISSIONS,
  },
  ADMIN_CLIENTE: {
    role: 'ADMIN_CLIENTE',
    level: 50,
    label: 'Administrador de cliente',
    description:
      'Administra su organización: usuarios de niveles inferiores, reglas de alerta y reportes. No accede a credenciales ni integraciones.',
    global: false,
    permissions: CLIENT_ADMIN_PERMISSIONS,
  },
  OPERADOR: {
    role: 'OPERADOR',
    level: 30,
    label: 'Operador',
    description:
      'Supervisa la operación: consulta datos, confirma alertas y genera reportes. No administra usuarios ni configuración.',
    global: false,
    permissions: OPERATOR_PERMISSIONS,
  },
  VISUALIZADOR: {
    role: 'VISUALIZADOR',
    level: 10,
    label: 'Visualizador',
    description: 'Consulta información, históricos y reportes autorizados. Sin acciones administrativas.',
    global: false,
    permissions: VIEWER_PERMISSIONS,
  },
};

export const PERMISSION_LABELS: Record<Permission, string> = {
  'dashboard:view': 'Ver dashboard',
  'devices:view': 'Ver monitores',
  'history:view': 'Consultar históricos',
  'history:export': 'Exportar datos (CSV)',
  'alerts:view': 'Ver alertas',
  'alerts:acknowledge': 'Confirmar alertas',
  'alerts:configure': 'Configurar reglas de alerta',
  'reports:view': 'Ver reportes',
  'reports:generate': 'Generar reportes',
  'installations:view': 'Ver instalaciones',
  'installations:manage': 'Gestionar instalaciones',
  'devices:manage': 'Registrar y configurar dispositivos',
  'users:view': 'Ver usuarios',
  'users:manage': 'Gestionar usuarios y niveles',
  'clients:manage': 'Gestionar clientes',
  'integrations:manage': 'Gestionar credenciales de dispositivos',
  'audit:view': 'Ver auditoría',
  'settings:view': 'Ver configuración personal',
};

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

export function roleHasPermission(role: Role, permission: Permission): boolean {
  return ROLE_DEFINITIONS[role].permissions.includes(permission);
}

export function roleLevel(role: Role): number {
  return ROLE_DEFINITIONS[role].level;
}

/**
 * Regla de jerarquía: un usuario solo puede asignar niveles estrictamente
 * inferiores al suyo. El SUPERADMIN puede asignar cualquier nivel.
 */
export function canAssignRole(actorRole: Role, targetRole: Role): boolean {
  if (actorRole === 'SUPERADMIN') return true;
  if (!roleHasPermission(actorRole, 'users:manage')) return false;
  if (ROLE_DEFINITIONS[targetRole].global) return false;
  return roleLevel(targetRole) < roleLevel(actorRole);
}

/** Roles que un actor puede asignar dentro de una organización. */
export function assignableRoles(actorRole: Role): Role[] {
  return ROLES.filter((r) => !ROLE_DEFINITIONS[r].global && canAssignRole(actorRole, r));
}

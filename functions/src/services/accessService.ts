/**
 * Contexto de acceso por solicitud y comprobaciones de autorización
 * por organización, instalación, dispositivo y acción (nivel de usuario).
 */
import type { DataStore } from '../repositories/dataStore';
import { ROLE_DEFINITIONS, roleHasPermission, type Permission, type Role } from '../shared/roles';
import type { Device, Membership, UserProfile } from '../shared/types';
import { Errors } from '../utils/errors';

export interface AccessContext {
  uid: string;
  email: string;
  profile: UserProfile;
  isSuperadmin: boolean;
  memberships: Membership[];
}

export async function buildAccessContext(store: DataStore, uid: string, email: string | null): Promise<AccessContext> {
  const profile = await store.getUser(uid);
  if (!profile) throw Errors.forbidden('Su usuario no está registrado en GM_PLANTA. Contacte a su administrador.');
  if (!profile.active) throw Errors.userDisabled();
  const memberships = (await store.listMembershipsByUser(uid)).filter((m) => m.active);
  return {
    uid,
    email: email ?? profile.email,
    profile,
    isSuperadmin: profile.globalRole === 'SUPERADMIN',
    memberships,
  };
}

/** Rol efectivo del usuario dentro de una organización (SUPERADMIN prevalece). */
export function roleInOrganization(ctx: AccessContext, organizationId: string): Role | null {
  if (ctx.isSuperadmin) return 'SUPERADMIN';
  return ctx.memberships.find((m) => m.organizationId === organizationId)?.role ?? null;
}

export function hasPermissionInOrg(ctx: AccessContext, organizationId: string, permission: Permission): boolean {
  const role = roleInOrganization(ctx, organizationId);
  return role !== null && roleHasPermission(role, permission);
}

/** true si el usuario tiene el permiso en al menos una organización. */
export function hasAnyPermission(ctx: AccessContext, permission: Permission): boolean {
  if (ctx.isSuperadmin) return true;
  return ctx.memberships.some((m) => roleHasPermission(m.role, permission));
}

/**
 * Organizaciones donde el usuario tiene el permiso.
 * undefined = todas (SUPERADMIN).
 */
export function organizationsWithPermission(ctx: AccessContext, permission: Permission): string[] | undefined {
  if (ctx.isSuperadmin) return undefined;
  return ctx.memberships.filter((m) => roleHasPermission(m.role, permission)).map((m) => m.organizationId);
}

export function canAccessInstallation(ctx: AccessContext, organizationId: string, installationId: string, permission: Permission): boolean {
  if (ctx.isSuperadmin) return true;
  const m = ctx.memberships.find((x) => x.organizationId === organizationId);
  if (!m || !roleHasPermission(m.role, permission)) return false;
  return m.installationIds === null || m.installationIds.includes(installationId);
}

export function canAccessDevice(ctx: AccessContext, device: Pick<Device, 'organizationId' | 'installationId'>, permission: Permission): boolean {
  return canAccessInstallation(ctx, device.organizationId, device.installationId, permission);
}

export function assertOrgPermission(ctx: AccessContext, organizationId: string, permission: Permission): void {
  if (!hasPermissionInOrg(ctx, organizationId, permission)) throw Errors.forbidden();
}

/** Carga un dispositivo y verifica acceso. Devuelve 404 si no tiene acceso (no revela existencia). */
export async function loadAuthorizedDevice(store: DataStore, ctx: AccessContext, deviceId: string, permission: Permission): Promise<Device> {
  const device = await store.getDevice(deviceId);
  if (!device) throw Errors.notFound('Dispositivo');
  if (!canAccessDevice(ctx, device, 'devices:view')) throw Errors.notFound('Dispositivo');
  if (!canAccessDevice(ctx, device, permission)) throw Errors.forbidden();
  return device;
}

/** Filtra una lista de entidades por instalación autorizada. */
export function filterByInstallationAccess<T extends { organizationId: string; installationId: string }>(
  ctx: AccessContext,
  items: T[],
  permission: Permission,
): T[] {
  return items.filter((i) => canAccessInstallation(ctx, i.organizationId, i.installationId, permission));
}

export function effectivePermissions(ctx: AccessContext): { byOrg: Record<string, string[]>; union: string[] } {
  const byOrg: Record<string, string[]> = {};
  const union = new Set<string>();
  if (ctx.isSuperadmin) {
    ROLE_DEFINITIONS.SUPERADMIN.permissions.forEach((p) => union.add(p));
    byOrg['*'] = [...ROLE_DEFINITIONS.SUPERADMIN.permissions];
  }
  for (const m of ctx.memberships) {
    const perms = [...ROLE_DEFINITIONS[m.role].permissions];
    byOrg[m.organizationId] = perms;
    perms.forEach((p) => union.add(p));
  }
  return { byOrg, union: [...union].sort() };
}

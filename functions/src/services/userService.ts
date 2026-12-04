/**
 * Módulo de usuarios por niveles.
 *
 * Reglas:
 *  - Un actor solo gestiona usuarios de organizaciones donde tiene `users:manage`.
 *  - Solo puede asignar niveles estrictamente inferiores al suyo (canAssignRole).
 *  - Solo puede modificar usuarios cuyo nivel, en cada organización que comparte, sea inferior al suyo.
 *  - Nadie puede modificar su propio nivel ni desactivarse a sí mismo.
 *  - Solo el SUPERADMIN crea otros SUPERADMIN.
 *  - Toda acción queda en auditoría.
 */
import type { DataStore } from '../repositories/dataStore';
import type { IdentityProvider } from './identityProvider';
import type { AccessContext } from './accessService';
import { hasPermissionInOrg, organizationsWithPermission, roleInOrganization } from './accessService';
import { canAssignRole, type Role } from '../shared/roles';
import type { ManagedUser, Membership, UserProfile } from '../shared/types';
import { Errors } from '../utils/errors';

export class UserService {
  constructor(
    private readonly store: DataStore,
    private readonly identity: IdentityProvider,
    private readonly now: () => number = Date.now,
  ) {}

  private async audit(ctx: AccessContext, organizationId: string | null, action: string, target: string, details: Record<string, unknown>) {
    await this.store.appendAudit({ actorId: ctx.uid, organizationId, action, target, details, timestamp: this.now() });
  }

  private async assertInstallations(organizationId: string, installationIds: string[] | null) {
    if (installationIds === null) return;
    const valid = new Set((await this.store.listInstallations([organizationId])).map((i) => i.id));
    for (const id of installationIds) if (!valid.has(id)) throw Errors.badRequest('Una de las instalaciones no pertenece a la organización.');
  }

  /** ¿Puede el actor gestionar al usuario objetivo? */
  canManageTarget(ctx: AccessContext, target: UserProfile, targetMemberships: Membership[]): boolean {
    if (ctx.uid === target.uid) return false;
    if (ctx.isSuperadmin) return true;
    if (target.globalRole === 'SUPERADMIN') return false;
    if (targetMemberships.length === 0) return false;
    return targetMemberships.every((m) => {
      const actorRole = roleInOrganization(ctx, m.organizationId);
      return actorRole !== null && hasPermissionInOrg(ctx, m.organizationId, 'users:manage') && canAssignRole(actorRole, m.role);
    });
  }

  async list(ctx: AccessContext, organizationId?: string): Promise<ManagedUser[]> {
    const allowedOrgs = organizationsWithPermission(ctx, 'users:view');
    let orgs: string[] | undefined;
    if (organizationId) {
      if (allowedOrgs && !allowedOrgs.includes(organizationId)) throw Errors.forbidden();
      orgs = [organizationId];
    } else {
      orgs = allowedOrgs;
    }
    let memberships: Membership[];
    let uids: string[] | undefined;
    if (orgs === undefined) {
      const all = await this.store.listUsers();
      const ms = await Promise.all(all.map((u) => this.store.listMembershipsByUser(u.uid)));
      memberships = ms.flat();
      return all.map((u) => this.toManaged(u, memberships.filter((m) => m.userId === u.uid)));
    }
    memberships = (await Promise.all(orgs.map((o) => this.store.listMembershipsByOrganization(o)))).flat();
    uids = [...new Set(memberships.map((m) => m.userId))];
    const users = await this.store.listUsers(uids);
    // Un administrador de cliente solo ve las membresías de sus organizaciones.
    return users.map((u) => this.toManaged(u, memberships.filter((m) => m.userId === u.uid)));
  }

  private toManaged(u: UserProfile, memberships: Membership[]): ManagedUser {
    return { uid: u.uid, email: u.email, displayName: u.displayName, active: u.active, globalRole: u.globalRole, memberships };
  }

  async create(
    ctx: AccessContext,
    input: { email: string; displayName: string; organizationId: string; role: Role; installationIds: string[] | null },
  ): Promise<{ user: ManagedUser; passwordSetupLink: string | null }> {
    const org = await this.store.getOrganization(input.organizationId);
    if (!org) throw Errors.notFound('Organización');
    const actorRole = roleInOrganization(ctx, input.organizationId);
    if (!actorRole || !hasPermissionInOrg(ctx, input.organizationId, 'users:manage')) throw Errors.forbidden();
    if (!canAssignRole(actorRole, input.role)) throw Errors.forbidden('No puede asignar un nivel igual o superior al suyo.');
    await this.assertInstallations(input.organizationId, input.installationIds);

    const existing = (await this.store.listUsers()).find((u) => u.email.toLowerCase() === input.email.toLowerCase());
    let profile: UserProfile;
    let link: string | null = null;
    if (existing) {
      const existingMembership = await this.store.getMembership(existing.uid, input.organizationId);
      if (existingMembership) throw Errors.conflict('USUARIO_EXISTENTE', 'El usuario ya pertenece a esta organización.');
      profile = existing;
    } else {
      let uid: string;
      try {
        ({ uid } = await this.identity.createUser({ email: input.email, displayName: input.displayName }));
      } catch (err) {
        const code = (err as { code?: string })?.code ?? '';
        if (code.includes('email-already-exists')) {
          throw Errors.conflict('CORREO_EXISTENTE', 'El correo ya existe en Firebase Authentication pero no en GM_PLANTA. Regístrelo con el script de alta.');
        }
        throw err;
      }
      profile = {
        uid,
        email: input.email,
        displayName: input.displayName,
        globalRole: input.role === 'SUPERADMIN' ? 'SUPERADMIN' : null,
        active: true,
        createdAt: this.now(),
      };
      await this.store.upsertUser(profile);
      try {
        link = await this.identity.generatePasswordResetLink(input.email);
      } catch {
        link = null;
      }
    }

    if (input.role === 'SUPERADMIN') {
      profile = await this.store.upsertUser({ ...profile, globalRole: 'SUPERADMIN' });
    } else {
      await this.store.upsertMembership({
        userId: profile.uid,
        organizationId: input.organizationId,
        role: input.role,
        installationIds: input.installationIds,
        active: true,
        createdAt: this.now(),
      });
    }
    await this.audit(ctx, input.organizationId, 'USUARIO_CREADO', profile.uid, { email: input.email, role: input.role });
    const memberships = await this.store.listMembershipsByUser(profile.uid);
    return { user: this.toManaged(profile, memberships), passwordSetupLink: link };
  }

  async update(ctx: AccessContext, uid: string, patch: { displayName?: string; active?: boolean }): Promise<ManagedUser> {
    const target = await this.store.getUser(uid);
    if (!target) throw Errors.notFound('Usuario');
    const memberships = await this.store.listMembershipsByUser(uid);
    if (!this.canManageTarget(ctx, target, memberships)) throw Errors.forbidden('No puede modificar a este usuario.');
    const next: UserProfile = { ...target, ...('displayName' in patch && patch.displayName ? { displayName: patch.displayName } : {}) };
    if (patch.active !== undefined) next.active = patch.active;
    await this.identity.updateUser(uid, { displayName: next.displayName, disabled: !next.active });
    if (patch.active === false) await this.identity.revokeSessions(uid);
    await this.store.upsertUser(next);
    await this.audit(ctx, memberships[0]?.organizationId ?? null, 'USUARIO_ACTUALIZADO', uid, patch);
    return this.toManaged(next, memberships);
  }

  async setMembership(
    ctx: AccessContext,
    uid: string,
    organizationId: string,
    input: { role: Role; installationIds: string[] | null; active: boolean },
  ): Promise<Membership> {
    if (uid === ctx.uid) throw Errors.forbidden('No puede modificar su propio nivel de acceso.');
    const target = await this.store.getUser(uid);
    if (!target) throw Errors.notFound('Usuario');
    if (!(await this.store.getOrganization(organizationId))) throw Errors.notFound('Organización');
    const actorRole = roleInOrganization(ctx, organizationId);
    if (!actorRole || !hasPermissionInOrg(ctx, organizationId, 'users:manage')) throw Errors.forbidden();
    if (input.role === 'SUPERADMIN') throw Errors.badRequest('El nivel Superadministrador es global; no se asigna por organización.');
    if (!canAssignRole(actorRole, input.role)) throw Errors.forbidden('No puede asignar un nivel igual o superior al suyo.');
    if (target.globalRole === 'SUPERADMIN' && !ctx.isSuperadmin) throw Errors.forbidden();
    const existing = await this.store.getMembership(uid, organizationId);
    if (existing && !canAssignRole(actorRole, existing.role)) throw Errors.forbidden('No puede modificar a un usuario de nivel igual o superior.');
    await this.assertInstallations(organizationId, input.installationIds);
    const m = await this.store.upsertMembership({
      userId: uid,
      organizationId,
      role: input.role,
      installationIds: input.installationIds,
      active: input.active,
      createdAt: existing?.createdAt ?? this.now(),
    });
    await this.audit(ctx, organizationId, existing ? 'NIVEL_ACTUALIZADO' : 'MEMBRESIA_CREADA', uid, {
      before: existing?.role ?? null,
      after: input.role,
      installationIds: input.installationIds,
      active: input.active,
    });
    return m;
  }

  async removeMembership(ctx: AccessContext, uid: string, organizationId: string): Promise<void> {
    if (uid === ctx.uid) throw Errors.forbidden('No puede retirarse su propio acceso.');
    const actorRole = roleInOrganization(ctx, organizationId);
    if (!actorRole || !hasPermissionInOrg(ctx, organizationId, 'users:manage')) throw Errors.forbidden();
    const existing = await this.store.getMembership(uid, organizationId);
    if (!existing) throw Errors.notFound('Membresía');
    if (!canAssignRole(actorRole, existing.role)) throw Errors.forbidden('No puede modificar a un usuario de nivel igual o superior.');
    await this.store.deleteMembership(uid, organizationId);
    await this.audit(ctx, organizationId, 'MEMBRESIA_ELIMINADA', uid, { role: existing.role });
  }

  /** Permite al superadmin conceder/retirar el nivel global. */
  async setSuperadmin(ctx: AccessContext, uid: string, value: boolean): Promise<UserProfile> {
    if (!ctx.isSuperadmin) throw Errors.forbidden();
    if (uid === ctx.uid) throw Errors.forbidden('No puede modificar su propio nivel de acceso.');
    const target = await this.store.getUser(uid);
    if (!target) throw Errors.notFound('Usuario');
    const next = await this.store.upsertUser({ ...target, globalRole: value ? 'SUPERADMIN' : null });
    await this.audit(ctx, null, value ? 'SUPERADMIN_CONCEDIDO' : 'SUPERADMIN_RETIRADO', uid, {});
    return next;
  }
}

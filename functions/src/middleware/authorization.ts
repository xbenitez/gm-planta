/**
 * Autorización por nivel. Estas guardas son la primera barrera;
 * cada controlador verifica además organización, instalación y dispositivo
 * del recurso concreto (ver accessService).
 */
import type { NextFunction, Request, Response } from 'express';
import type { Permission } from '../shared/roles';
import { hasAnyPermission } from '../services/accessService';
import { Errors } from '../utils/errors';

/** Exige que el usuario tenga el permiso en al menos una organización. */
export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.access) return next(Errors.unauthenticated());
    if (!hasAnyPermission(req.access, permission)) return next(Errors.forbidden());
    next();
  };
}

export function requireSuperadmin() {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.access) return next(Errors.unauthenticated());
    if (!req.access.isSuperadmin) return next(Errors.forbidden('Solo el Superadministrador puede realizar esta acción.'));
    next();
  };
}

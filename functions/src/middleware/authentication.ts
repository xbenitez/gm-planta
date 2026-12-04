/**
 * Autenticación: verifica el ID token de Firebase (Admin SDK) en CADA solicitud
 * y construye el contexto de acceso con perfil y membresías actuales.
 */
import type { NextFunction, Request, Response } from 'express';
import type { DataStore } from '../repositories/dataStore';
import type { IdentityProvider } from '../services/identityProvider';
import { buildAccessContext, type AccessContext } from '../services/accessService';
import { AppError, Errors } from '../utils/errors';

declare module 'express-serve-static-core' {
  interface Request {
    access?: AccessContext;
  }
}

export function authenticate(identity: IdentityProvider, store: DataStore) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const header = req.header('authorization') ?? '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match) return next(Errors.unauthenticated());
    let verified;
    try {
      verified = await identity.verifyIdToken(match[1].trim());
    } catch {
      return next(Errors.invalidToken());
    }
    try {
      req.access = await buildAccessContext(store, verified.uid, verified.email);
      next();
    } catch (err) {
      next(err instanceof AppError ? err : Errors.forbidden());
    }
  };
}

export function requireAccess(req: Request): AccessContext {
  if (!req.access) throw Errors.unauthenticated();
  return req.access;
}

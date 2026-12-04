/**
 * Limitador de solicitudes en memoria (ventana fija por minuto).
 * Protege contra abuso por usuario/IP dentro de cada instancia de la función.
 * Para límites globales entre instancias, usar Firebase App Check o API Gateway.
 */
import type { NextFunction, Request, Response } from 'express';
import { Errors } from '../utils/errors';

export function rateLimit(limitPerMinute: number, now: () => number = Date.now) {
  const buckets = new Map<string, { windowStart: number; count: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const id = req.access?.uid ?? req.ip ?? 'anon';
    const t = now();
    const b = buckets.get(id);
    if (!b || t - b.windowStart >= 60_000) {
      buckets.set(id, { windowStart: t, count: 1 });
    } else {
      b.count++;
      if (b.count > limitPerMinute) {
        res.setHeader('Retry-After', String(Math.ceil((60_000 - (t - b.windowStart)) / 1000)));
        return next(Errors.rateLimited());
      }
    }
    if (buckets.size > 10_000) buckets.clear();
    next();
  };
}

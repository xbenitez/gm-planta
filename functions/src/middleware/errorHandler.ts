/**
 * Manejo centralizado de errores: respuestas uniformes y sin secretos.
 */
import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors';

export function errorHandler(logger: { error: (...a: unknown[]) => void } = console) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  return (err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      const first = err.issues[0];
      const where = first?.path?.join('.') || 'parámetros';
      return res.status(400).json({ error: { code: 'VALIDACION', message: `Parámetro inválido (${where}): ${first?.message ?? ''}` } });
    }
    if (err instanceof AppError) {
      return res.status(err.status).json({ error: { code: err.code, message: err.message } });
    }
    const e = err as { type?: string; status?: number };
    if (e?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'JSON_INVALIDO', message: 'El cuerpo de la solicitud no es JSON válido.' } });
    }
    // Registrar solo el tipo/mensaje, nunca cabeceras ni cuerpos (pueden contener tokens).
    logger.error('Error no controlado', { path: req.path, message: (err as Error)?.message });
    return res.status(500).json({ error: { code: 'ERROR_INTERNO', message: 'Ocurrió un error interno. Intente nuevamente.' } });
  };
}

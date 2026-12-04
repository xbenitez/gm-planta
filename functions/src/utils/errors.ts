/**
 * Errores de aplicación con código estable y mensaje comprensible en español.
 * Los mensajes NUNCA deben incluir secretos, tokens ni URLs internas.
 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const Errors = {
  unauthenticated: () => new AppError(401, 'NO_AUTENTICADO', 'Debe iniciar sesión para acceder a este recurso.'),
  invalidToken: () => new AppError(401, 'TOKEN_INVALIDO', 'La sesión no es válida o ha expirado. Inicie sesión nuevamente.'),
  userDisabled: () => new AppError(403, 'USUARIO_INACTIVO', 'El usuario está desactivado. Contacte a su administrador.'),
  forbidden: (msg = 'No tiene permisos para realizar esta acción.') => new AppError(403, 'SIN_PERMISOS', msg),
  notFound: (what = 'Recurso') => new AppError(404, 'NO_ENCONTRADO', `${what} no encontrado.`),
  badRequest: (msg: string) => new AppError(400, 'SOLICITUD_INVALIDA', msg),
  conflict: (code: string, msg: string) => new AppError(409, code, msg),
  deviceNotLinked: () =>
    new AppError(409, 'DISPOSITIVO_NO_CONFIGURADO', 'El dispositivo aún no está vinculado con su identificador de ThingsBoard.'),
  rateLimited: () => new AppError(429, 'LIMITE_SOLICITUDES', 'Demasiadas solicitudes. Intente nuevamente en unos segundos.'),
  integrationNotConfigured: () =>
    new AppError(503, 'INTEGRACION_NO_CONFIGURADA', 'La integración con la plataforma de telemetría no está configurada.'),
};

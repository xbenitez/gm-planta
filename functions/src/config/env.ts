/**
 * Configuración del backend.
 * - Los valores no sensibles se leen de variables de entorno (functions/.env).
 * - THINGSBOARD_API_KEY se lee de Secret Manager (ver index.ts → defineSecret).
 */
export interface AppConfig {
  thingsboardUrl: string;
  timezone: string;
  allowedOrigins: string[];
  /** Máximo de puntos por clave en una consulta histórica. */
  maxHistoryPoints: number;
  /** Máximo rango histórico permitido (días). */
  maxHistoryDays: number;
  /** TTL de caché para últimos valores (ms). */
  latestCacheTtlMs: number;
  /** Solicitudes por minuto por usuario. */
  rateLimitPerMinute: number;
  tbTimeoutMs: number;
  tbMaxRetries: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    thingsboardUrl: (env.THINGSBOARD_URL || 'https://thingsboard.cloud').replace(/\/+$/, ''),
    timezone: env.APP_TIMEZONE || 'America/Guayaquil',
    allowedOrigins: (env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    maxHistoryPoints: Number(env.MAX_HISTORY_POINTS || 5000),
    maxHistoryDays: Number(env.MAX_HISTORY_DAYS || 93),
    latestCacheTtlMs: Number(env.LATEST_CACHE_TTL_MS || 30_000),
    rateLimitPerMinute: Number(env.RATE_LIMIT_PER_MINUTE || 120),
    tbTimeoutMs: Number(env.TB_TIMEOUT_MS || 10_000),
    tbMaxRetries: Number(env.TB_MAX_RETRIES || 2),
  };
}

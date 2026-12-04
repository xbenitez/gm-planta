/**
 * thingsboardService: cliente REST de ThingsBoard Cloud, solo desde el servidor.
 *
 * - Autenticación preferida: API key (cabecera `X-Authorization: ApiKey <API_KEY>`).
 * - Alternativa: JWT obtenido en el servidor con usuario/contraseña técnica
 *   (`/api/auth/login`), renovado automáticamente. Nunca se expone al navegador.
 * - Timeout, reintentos limitados con espera exponencial y mapeo de errores
 *   a mensajes comprensibles sin filtrar secretos.
 */
import { AppError } from '../utils/errors';
import type { LatestValue, TbAggregation, TelemetrySeries } from '../shared/types';
import { toNumberOrNull, toTimestampOrNull } from '../shared/telemetry';

export type TbAuth =
  | { kind: 'apiKey'; apiKey: string }
  | { kind: 'jwt'; username: string; password: string }
  | { kind: 'none' };

export interface ThingsboardOptions {
  baseUrl: string;
  auth: TbAuth;
  timeoutMs?: number;
  maxRetries?: number;
  /** Inyectable para pruebas. */
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  latestCacheTtlMs?: number;
  now?: () => number;
}

export interface HistoryQuery {
  keys: string[];
  startTs: number;
  endTs: number;
  limit?: number;
  agg?: TbAggregation;
  interval?: number | null;
  orderBy?: 'ASC' | 'DESC';
}

export class ThingsboardError extends AppError {
  constructor(status: number, code: string, message: string) {
    super(status, code, message);
    this.name = 'ThingsboardError';
  }
}

const DEVICE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidThingsboardId(id: string): boolean {
  return DEVICE_ID_RE.test(id);
}

/** Normaliza la respuesta de /values/timeseries a puntos numéricos seguros. */
export function normalizeTimeseries(body: unknown): TelemetrySeries {
  const out: TelemetrySeries = {};
  if (!body || typeof body !== 'object') return out;
  for (const [key, arr] of Object.entries(body as Record<string, unknown>)) {
    if (!Array.isArray(arr)) continue;
    out[key] = arr
      .map((p) => {
        const item = (p ?? {}) as { ts?: unknown; value?: unknown };
        const ts = toTimestampOrNull(item.ts);
        if (ts === null) return null;
        const raw = item.value === null || item.value === undefined ? null : String(item.value);
        return { ts, value: toNumberOrNull(item.value), raw };
      })
      .filter((p): p is { ts: number; value: number | null; raw: string | null } => p !== null)
      .sort((a, b) => a.ts - b.ts);
  }
  return out;
}

export class ThingsboardService {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly cacheTtl: number;
  private jwt: { token: string; expiresAt: number } | null = null;
  private latestCache = new Map<string, { at: number; value: LatestValue[] }>();

  constructor(private readonly opts: ThingsboardOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, '');
    if (!this.baseUrl.startsWith('https://') && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(this.baseUrl)) {
      throw new Error('THINGSBOARD_URL debe usar HTTPS.');
    }
    this.timeoutMs = opts.timeoutMs ?? 10_000;
    this.maxRetries = opts.maxRetries ?? 2;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = opts.now ?? Date.now;
    this.cacheTtl = opts.latestCacheTtlMs ?? 30_000;
  }

  get configured(): boolean {
    return this.opts.auth.kind !== 'none';
  }

  /* ----------------------------- API pública ----------------------------- */

  async getTimeseriesKeys(deviceId: string): Promise<string[]> {
    this.assertDeviceId(deviceId);
    const body = await this.request(`/api/plugins/telemetry/DEVICE/${deviceId}/keys/timeseries`);
    if (!Array.isArray(body)) return [];
    return body.filter((k): k is string => typeof k === 'string').sort();
  }

  async getLatest(deviceId: string, keys: string[]): Promise<LatestValue[]> {
    this.assertDeviceId(deviceId);
    const cleanKeys = this.cleanKeys(keys);
    if (cleanKeys.length === 0) return [];
    const cacheKey = `${deviceId}|${cleanKeys.join(',')}`;
    const cached = this.latestCache.get(cacheKey);
    if (cached && this.now() - cached.at < this.cacheTtl) return cached.value;

    const qs = new URLSearchParams({ keys: cleanKeys.join(','), useStrictDataTypes: 'false' });
    const body = await this.request(`/api/plugins/telemetry/DEVICE/${deviceId}/values/timeseries?${qs}`);
    const series = normalizeTimeseries(body);
    const result: LatestValue[] = cleanKeys.map((key) => {
      const pts = series[key];
      const last = pts && pts.length ? pts[pts.length - 1] : null;
      return { key, ts: last?.ts ?? null, value: last?.value ?? null, raw: last?.raw ?? null };
    });
    this.latestCache.set(cacheKey, { at: this.now(), value: result });
    return result;
  }

  async getHistory(deviceId: string, q: HistoryQuery): Promise<TelemetrySeries> {
    this.assertDeviceId(deviceId);
    const keys = this.cleanKeys(q.keys);
    if (keys.length === 0) return {};
    const params = new URLSearchParams({
      keys: keys.join(','),
      startTs: String(Math.trunc(q.startTs)),
      endTs: String(Math.trunc(q.endTs)),
      limit: String(q.limit ?? 1000),
      agg: q.agg ?? 'NONE',
      orderBy: q.orderBy ?? 'ASC',
      useStrictDataTypes: 'false',
    });
    if (q.agg && q.agg !== 'NONE' && q.interval) params.set('interval', String(q.interval));
    const body = await this.request(`/api/plugins/telemetry/DEVICE/${deviceId}/values/timeseries?${params}`);
    const series = normalizeTimeseries(body);
    for (const k of keys) if (!series[k]) series[k] = [];
    return series;
  }

  clearCache(): void {
    this.latestCache.clear();
  }

  /* ----------------------------- Internos ----------------------------- */

  private assertDeviceId(id: string) {
    if (!isValidThingsboardId(id)) {
      throw new ThingsboardError(400, 'TB_ID_INVALIDO', 'El identificador de ThingsBoard no tiene un formato válido.');
    }
  }

  private cleanKeys(keys: string[]): string[] {
    return [...new Set(keys.map((k) => k.trim()).filter((k) => /^[\w.\-:]{1,100}$/.test(k)))];
  }

  private async authHeader(forceRefresh = false): Promise<Record<string, string>> {
    const auth = this.opts.auth;
    if (auth.kind === 'apiKey') return { 'X-Authorization': `ApiKey ${auth.apiKey}` };
    if (auth.kind === 'jwt') {
      if (!this.jwt || forceRefresh || this.jwt.expiresAt < this.now() + 60_000) {
        const res = await this.rawFetch(`${this.baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: auth.username, password: auth.password }),
        });
        if (!res.ok) throw this.mapStatus(res.status);
        const data = (await res.json()) as { token?: string };
        if (!data.token) throw this.mapStatus(401);
        // Sin decodificar: asumimos validez conservadora de 15 min.
        this.jwt = { token: data.token, expiresAt: this.now() + 15 * 60_000 };
      }
      return { 'X-Authorization': `Bearer ${this.jwt.token}` };
    }
    throw new ThingsboardError(503, 'INTEGRACION_NO_CONFIGURADA', 'La integración con ThingsBoard no está configurada.');
  }

  private async rawFetch(url: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await this.fetchImpl(url, { ...init, signal: controller.signal });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        throw new ThingsboardError(504, 'TB_TIMEOUT', 'ThingsBoard no respondió a tiempo. Intente nuevamente.');
      }
      throw new ThingsboardError(502, 'TB_CONEXION', 'No fue posible conectar con ThingsBoard.');
    } finally {
      clearTimeout(timer);
    }
  }

  private mapStatus(status: number): ThingsboardError {
    if (status === 401) return new ThingsboardError(502, 'TB_AUTENTICACION', 'La credencial de integración con ThingsBoard es inválida o expiró.');
    if (status === 403) return new ThingsboardError(502, 'TB_PERMISOS', 'La credencial de integración no tiene permisos sobre este dispositivo.');
    if (status === 404) return new ThingsboardError(404, 'TB_DISPOSITIVO_INEXISTENTE', 'El dispositivo no existe en ThingsBoard.');
    if (status === 429) return new ThingsboardError(503, 'TB_LIMITE', 'ThingsBoard alcanzó su límite de solicitudes. Intente más tarde.');
    if (status >= 500) return new ThingsboardError(503, 'TB_NO_DISPONIBLE', 'ThingsBoard no está disponible temporalmente.');
    return new ThingsboardError(502, 'TB_ERROR', `ThingsBoard respondió con un error (${status}).`);
  }

  private isRetryable(err: unknown): boolean {
    return err instanceof ThingsboardError && ['TB_TIMEOUT', 'TB_CONEXION', 'TB_NO_DISPONIBLE', 'TB_LIMITE'].includes(err.code);
  }

  private async request(path: string): Promise<unknown> {
    let attempt = 0;
    let refreshedJwt = false;
    for (;;) {
      try {
        const headers = await this.authHeader(false);
        const res = await this.rawFetch(`${this.baseUrl}${path}`, { method: 'GET', headers: { ...headers, Accept: 'application/json' } });
        if (res.status === 401 && this.opts.auth.kind === 'jwt' && !refreshedJwt) {
          refreshedJwt = true;
          this.jwt = null;
          continue;
        }
        if (!res.ok) throw this.mapStatus(res.status);
        const text = await res.text();
        if (!text) return {};
        try {
          return JSON.parse(text);
        } catch {
          throw new ThingsboardError(502, 'TB_RESPUESTA_INVALIDA', 'ThingsBoard devolvió una respuesta no válida.');
        }
      } catch (err) {
        if (attempt < this.maxRetries && this.isRetryable(err)) {
          attempt++;
          await this.sleep(300 * 2 ** (attempt - 1));
          continue;
        }
        throw err;
      }
    }
  }
}

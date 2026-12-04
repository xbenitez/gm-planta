/**
 * Cliente LIVE: llama al backend /api con el ID token de Firebase.
 * VITE_API_BASE_URL permite usar un backend en otro dominio (plan gratuito: Render);
 * vacío = mismo dominio (Firebase Hosting + Cloud Functions).
 * Nunca consulta ThingsBoard directamente ni maneja credenciales de integración.
 * Si el backend falla, se propaga el error real (sin sustituir por datos simulados).
 */
import { getFirebaseAuth } from '../firebase';
import { ApiError, type GmApi, type HistoryParams } from './types';

const API_BASE = String(import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

async function token(): Promise<string> {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new ApiError(401, 'NO_AUTENTICADO', 'Debe iniciar sesión.');
  return user.getIdToken();
}

async function call<T>(method: string, path: string, body?: unknown, raw = false): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api${path}`, {
      method,
      headers: { Authorization: `Bearer ${await token()}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, 'SIN_CONEXION', 'No fue posible conectar con el servidor de GM_PLANTA. Si estuvo inactivo, puede tardar hasta un minuto en iniciar; intente de nuevo.');
  }
  if (!res.ok) {
    let code = 'ERROR';
    let message = `Error del servidor (${res.status}).`;
    try {
      const j = (await res.json()) as { error?: { code: string; message: string } };
      if (j.error) ({ code, message } = j.error);
    } catch {
      /* respuesta no JSON */
    }
    throw new ApiError(res.status, code, message);
  }
  if (raw) return (await res.blob()) as T;
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const qs = (p: HistoryParams, extra: Record<string, string> = {}) =>
  new URLSearchParams({ keys: p.keys.join(','), startTs: String(p.startTs), endTs: String(p.endTs), agg: p.agg ?? 'AUTO', ...extra }).toString();

export const liveApi: GmApi = {
  mode: 'live',
  getMe: () => call('GET', '/me'),
  getRoles: () => call('GET', '/roles'),
  listOrganizations: () => call('GET', '/organizations'),
  listInstallations: () => call('GET', '/installations'),
  getInstallationOverview: (id) => call('GET', `/installations/${encodeURIComponent(id)}/overview`),
  listDevices: () => call('GET', '/devices'),
  getDevice: (id) => call('GET', `/devices/${encodeURIComponent(id)}`),
  getDeviceKeys: (id) => call('GET', `/devices/${encodeURIComponent(id)}/keys`),
  getLatest: (id) => call('GET', `/devices/${encodeURIComponent(id)}/latest`),
  getHistory: (id, p) => call('GET', `/devices/${encodeURIComponent(id)}/history?${qs(p)}`),
  downloadHistoryCsv: (id, p) => call('GET', `/devices/${encodeURIComponent(id)}/history?${qs(p, { format: 'csv' })}`, undefined, true),
  listAlerts: (q = {}) => {
    const params = new URLSearchParams();
    if (q.status) params.set('status', q.status.join(','));
    if (q.deviceId) params.set('deviceId', q.deviceId);
    return call('GET', `/alerts?${params}`);
  },
  acknowledgeAlert: (id) => call('POST', `/alerts/${encodeURIComponent(id)}/acknowledge`),
  listAlertRules: () => call('GET', '/alert-rules'),
  createAlertRule: (r) => call('POST', '/admin/alert-rules', r),
  updateAlertRule: (id, patch) => call('PATCH', `/admin/alert-rules/${encodeURIComponent(id)}`, patch),
  listReports: () => call('GET', '/reports'),
  generateReport: (p) => call('POST', '/reports/generate', p),
  createClient: (name) => call('POST', '/admin/clients', { name }),
  createInstallation: (p) => call('POST', '/admin/installations', p),
  createDevice: (p) => call('POST', '/admin/devices', p),
  updateDevice: (id, p) => call('PATCH', `/admin/devices/${encodeURIComponent(id)}`, p),
  discoverKeys: async (tbId) => (await call<{ keys: string[] }>('GET', `/admin/thingsboard/devices/${encodeURIComponent(tbId)}/keys`)).keys,
  listUsers: (orgId) => call('GET', `/admin/users${orgId ? `?organizationId=${encodeURIComponent(orgId)}` : ''}`),
  createUser: (p) => call('POST', '/admin/users', p),
  updateUser: (uid, p) => call('PATCH', `/admin/users/${encodeURIComponent(uid)}`, p),
  setMembership: (uid, org, p) => call('PUT', `/admin/users/${encodeURIComponent(uid)}/memberships/${encodeURIComponent(org)}`, p),
  removeMembership: (uid, org) => call('DELETE', `/admin/users/${encodeURIComponent(uid)}/memberships/${encodeURIComponent(org)}`),
  listAudit: () => call('GET', '/admin/audit'),
};

import { MemoryStore } from '../src/repositories/memoryStore';
import { ThingsboardService } from '../src/services/thingsboardService';
import { NotConfiguredNotifier } from '../src/services/notificationService';
import type { IdentityProvider } from '../src/services/identityProvider';
import { loadConfig } from '../src/config/env';
import { createApp } from '../src/app';
import type { Role } from '../src/shared/roles';

export const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
export const TB_ID_1 = '11111111-1111-4111-8111-111111111111';
export const TB_ID_OTHER = '22222222-2222-4222-8222-222222222222';

/** Identidad falsa: el token "tok-<uid>" es válido para <uid>. */
export class FakeIdentity implements IdentityProvider {
  created: string[] = [];
  disabled = new Set<string>();
  async verifyIdToken(token: string) {
    if (!token.startsWith('tok-')) throw new Error('invalid');
    const uid = token.slice(4);
    return { uid, email: `${uid}@test.local` };
  }
  async createUser(input: { email: string }) {
    const uid = `new-${this.created.length + 1}`;
    this.created.push(input.email);
    return { uid };
  }
  async updateUser(uid: string, input: { disabled?: boolean }) {
    if (input.disabled) this.disabled.add(uid);
    else this.disabled.delete(uid);
  }
  async generatePasswordResetLink(email: string) {
    return `https://example.test/reset?e=${encodeURIComponent(email)}`;
  }
  async revokeSessions() {}
}

export type FetchHandler = (url: string, init?: RequestInit) => Response | Promise<Response>;

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

export function makeTb(handler: FetchHandler, opts: { apiKey?: string | null } = {}) {
  const calls: Array<{ url: string; headers: Record<string, string> }> = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), headers: (init?.headers ?? {}) as Record<string, string> });
    return handler(String(url), init);
  }) as unknown as typeof fetch;
  const tb = new ThingsboardService({
    baseUrl: 'https://thingsboard.cloud',
    auth: opts.apiKey === null ? { kind: 'none' } : { kind: 'apiKey', apiKey: opts.apiKey ?? 'test-key' },
    fetchImpl,
    sleep: async () => {},
    maxRetries: 2,
    now: () => NOW,
  });
  return { tb, calls };
}

/**
 * Escenario base:
 *  org-a (Cliente A): inst-a1, inst-a2. dev-1 vinculado en inst-a1 (co_adc), dev-2 pendiente en inst-a1, dev-3 en inst-a2.
 *  org-b (Cliente B): inst-b1, dev-b vinculado.
 *  Usuarios: super (SUPERADMIN), admin-a (ADMIN_CLIENTE org-a), oper-a (OPERADOR org-a),
 *            viewer-a (VISUALIZADOR org-a), viewer-a1 (VISUALIZADOR org-a solo inst-a1), admin-b (ADMIN_CLIENTE org-b), ghost (inactivo).
 */
export async function seedStore() {
  const s = new MemoryStore();
  await s.createOrganization({ id: 'org-a', name: 'Cliente A', status: 'ACTIVO', createdAt: NOW });
  await s.createOrganization({ id: 'org-b', name: 'Cliente B', status: 'ACTIVO', createdAt: NOW });
  for (const [id, org, name] of [
    ['inst-a1', 'org-a', 'Planta principal'],
    ['inst-a2', 'org-a', 'Planta secundaria'],
    ['inst-b1', 'org-b', 'Instalación B'],
  ]) {
    await s.createInstallation({ id, organizationId: org, name, location: '', description: '', status: 'ACTIVO', createdAt: NOW });
  }
  const dev = (id: string, org: string, inst: string, tbId: string | null, interval: number | null) =>
    s.createDevice({
      id,
      organizationId: org,
      installationId: inst,
      thingsboardDeviceId: tbId,
      name: id.toUpperCase(),
      description: '',
      hardware: '',
      expectedReportIntervalMinutes: interval,
      staleFactor: 2,
      status: tbId ? 'VINCULADO' : 'PENDIENTE_VINCULACION',
      createdAt: NOW,
      updatedAt: NOW,
    });
  await dev('dev-1', 'org-a', 'inst-a1', TB_ID_1, 45);
  await dev('dev-2', 'org-a', 'inst-a1', null, null);
  await dev('dev-3', 'org-a', 'inst-a2', TB_ID_1, 45);
  await dev('dev-b', 'org-b', 'inst-b1', TB_ID_OTHER, 45);
  for (const d of ['dev-1', 'dev-3', 'dev-b']) {
    await s.replaceSensors(d, [
      {
        deviceId: d,
        organizationId: d === 'dev-b' ? 'org-b' : 'org-a',
        telemetryKey: 'co_adc',
        name: 'MQ-7',
        variable: 'CO (índice ADC)',
        channel: 'A0',
        description: '',
        unit: 'ADC',
        calibrationStatus: 'SIN_CALIBRAR',
        minDisplay: 0,
        maxDisplay: 1023,
        visible: true,
        order: 0,
      },
    ]);
  }
  const user = (uid: string, globalRole: 'SUPERADMIN' | null = null, active = true) =>
    s.upsertUser({ uid, email: `${uid}@test.local`, displayName: uid, globalRole, active, createdAt: NOW });
  const member = (uid: string, org: string, role: Role, installationIds: string[] | null = null) =>
    s.upsertMembership({ userId: uid, organizationId: org, role, installationIds, active: true, createdAt: NOW });
  await user('super', 'SUPERADMIN');
  await user('admin-a');
  await member('admin-a', 'org-a', 'ADMIN_CLIENTE');
  await user('oper-a');
  await member('oper-a', 'org-a', 'OPERADOR');
  await user('viewer-a');
  await member('viewer-a', 'org-a', 'VISUALIZADOR');
  await user('viewer-a1');
  await member('viewer-a1', 'org-a', 'VISUALIZADOR', ['inst-a1']);
  await user('admin-b');
  await member('admin-b', 'org-b', 'ADMIN_CLIENTE');
  await user('ghost', null, false);
  await member('ghost', 'org-a', 'VISUALIZADOR');
  return s;
}

export function defaultTbHandler(): FetchHandler {
  return (url) => {
    if (url.includes('/keys/timeseries')) return jsonResponse(['co_adc', 'rssi']);
    if (url.includes('/values/timeseries')) {
      const u = new URL(url);
      if (u.searchParams.has('startTs')) {
        return jsonResponse({
          co_adc: [
            { ts: NOW - 3 * 2_700_000, value: '300' },
            { ts: NOW - 2 * 2_700_000, value: '320' },
            { ts: NOW - 2_700_000, value: '340' },
          ],
        });
      }
      return jsonResponse({ co_adc: [{ ts: NOW - 10 * 60_000, value: '340' }] });
    }
    return jsonResponse({}, 404);
  };
}

export async function buildTestApp(handler: FetchHandler = defaultTbHandler(), tbOpts: { apiKey?: string | null } = {}) {
  const store = await seedStore();
  const identity = new FakeIdentity();
  const { tb, calls } = makeTb(handler, tbOpts);
  const config = { ...loadConfig({}), rateLimitPerMinute: 1000 };
  const app = createApp({ config, store, identity, tb, notifier: new NotConfiguredNotifier(), now: () => NOW, logger: { error: () => {} } });
  return { app, store, identity, tb, calls };
}

export const auth = (uid: string) => ({ Authorization: `Bearer tok-${uid}` });

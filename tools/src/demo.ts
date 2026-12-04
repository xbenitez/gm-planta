/**
 * DATOS FICTICIOS para revisar la plataforma (flujo de trabajo y UX/UI) antes de conectar los equipos reales.
 *
 * Todo lo que crea este módulo:
 *  - vive en la organización `demo-org` («DEMO · Datos ficticios»), separada de `org-inicial`;
 *  - lleva el campo `demo: true` y un ID que empieza por `demo-`;
 *  - se borra por completo con `purgeDemo` (no toca MONITOR#1/2/3 reales ni sus datos).
 *
 * Los valores NO son mediciones: son curvas sintéticas para ver dashboards, históricos y alertas.
 * Los umbrales de las reglas DEMO tampoco están validados técnicamente.
 */
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { DEVICE_CATALOG } from '../../shared/catalog';
import { COLLECTIONS, dayKey, membershipId, type Reading } from '../../shared/ingest';
import type { Role } from '../../shared/roles';

export const DEMO_ORG = 'demo-org';
const INST_NORTE = 'demo-inst-norte';
const INST_SUR = 'demo-inst-sur';
const DAY = 86_400_000;
const MIN = 60_000;

/** Dispositivos DEMO: copian las variables de los monitores reales. */
export const DEMO_DEVICES = [
  { id: 'demo-monitor-1', from: 'monitor-1', installationId: INST_NORTE, mode: 'live' as const },
  { id: 'demo-monitor-2', from: 'monitor-2', installationId: INST_NORTE, mode: 'live' as const },
  { id: 'demo-monitor-3', from: 'monitor-3', installationId: INST_SUR, mode: 'offline' as const },
  { id: 'demo-monitor-4', from: 'monitor-1', installationId: INST_SUR, mode: 'sin-token' as const },
];

/** Usuarios DEMO, uno por nivel (el superadministrador real ya existe). */
export const DEMO_USERS: { tag: string; displayName: string; role: Role; installationIds: string[] | null }[] = [
  { tag: 'demo-admin', displayName: 'DEMO Admin de cliente', role: 'ADMIN_CLIENTE', installationIds: null },
  { tag: 'demo-operador', displayName: 'DEMO Operador', role: 'OPERADOR', installationIds: null },
  { tag: 'demo-visualizador', displayName: 'DEMO Visualizador', role: 'VISUALIZADOR', installationIds: null },
  { tag: 'demo-visor-sur', displayName: 'DEMO Visualizador (solo Planta Sur)', role: 'VISUALIZADOR', installationIds: [INST_SUR] },
];

/** Correo de cada usuario DEMO: alias "+demo-..." del correo base (llega al mismo buzón en Gmail). */
export function demoUserEmail(baseEmail: string, tag: string): string {
  const [local, domain] = baseEmail.trim().toLowerCase().split('@');
  if (!local || !domain) throw new Error('Correo base inválido.');
  return `${local.split('+')[0]}+${tag}@${domain}`;
}

/* ---------------- Curvas sintéticas ---------------- */

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
/** Ciclo diario: máximo a media tarde (hora de Ecuador ≈ UTC-5). */
const daily = (ts: number) => Math.sin(((ts / 3_600_000 - 5 - 9) / 24) * 2 * Math.PI);
/** Pico ficticio de MQ-135 de 1 h cada 6 h en demo-monitor-2 (para ver alertas abrirse y cerrarse). */
export const mq135Spike = (ts: number) => Math.floor(ts / 3_600_000) % 6 === 0;

export function demoValues(template: string, ts: number, noise: () => number): Record<string, number> {
  const n = (a: number) => (noise() - 0.5) * 2 * a;
  const d = daily(ts);
  if (template === 'monitor-1') {
    const raw = 250 + 70 * d + n(15);
    return { CO_raw: Math.round(raw), CO_min: Math.round(raw - 12 - Math.abs(n(8))), CO_max: Math.round(raw + 12 + Math.abs(n(8))) };
  }
  if (template === 'monitor-2') {
    const co = 950 + 180 * d + n(40);
    const mq = (mq135Spike(ts) ? 2450 : 1400 + 250 * d) + n(60);
    const ch4 = 720 + 90 * d + n(25);
    const adc = (mv: number) => Math.round(mv / 2 / 0.125);
    return { CO_mV: Math.round(co), MQ135_mV: Math.round(mq), CH4_mV: Math.round(ch4), CO_adc: adc(co), MQ135_adc: adc(mq), CH4_adc: adc(ch4) };
  }
  const v = (base: number, amp: number) => round(Math.max(0.05, base + amp * d + n(0.05)), 3);
  const V = { NO: v(0.9, 0.25), SO2: v(0.6, 0.15), HCL: v(0.45, 0.1), CO: v(1.2, 0.3), CO2: v(1.6, 0.35), NO2: v(0.5, 0.12) };
  return {
    pin_NO_V: V.NO, pin_SO2_V: V.SO2, pin_HCL_V: V.HCL, pin_CO_V: V.CO, pin_CO2_V: V.CO2, pin_NO2_V: V.NO2,
    NO: round(V.NO * 60, 1), SO2: round(V.SO2 * 5, 2), HCL: round(V.HCL * 2.5, 2), CO: round(V.CO * 40, 1), CO2: round(V.CO2 * 300, 0), NO2: round(V.NO2 * 2.5, 2),
  };
}

function attrsFor(template: string, now: number, noise: () => number) {
  const base = { fw: 'DEMO-4.0', rssi: -55 - Math.round(noise() * 20), ip: '192.168.0.' + (100 + Math.round(noise() * 50)), uptime_s: Math.round((now % (7 * DAY)) / 1000), heap: 23000 + Math.round(noise() * 4000), chip: 'DEMO', pending: 0 };
  return template === 'monitor-1' ? base : { ...base, ads_ok: true };
}

/* ---------------- Carga ---------------- */

export interface SeedDemoOptions {
  now?: number;
  days?: number;
  /** Correo base para los alias +demo-... (sin él no se crean usuarios). */
  usersBaseEmail?: string | null;
  /** Solo para emuladores: contraseña fija de los usuarios DEMO. */
  password?: string;
}

export async function seedDemo(db: Firestore, auth: Auth | null, opts: SeedDemoOptions = {}) {
  const now = opts.now ?? Date.now();
  const days = opts.days ?? 14;
  const noise = rng(20261204);
  const log: string[] = [];
  const demo = { demo: true };

  await db.collection(COLLECTIONS.organizations).doc(DEMO_ORG).set({ name: 'DEMO · Datos ficticios', status: 'ACTIVO', createdAt: now, ...demo });
  await db.collection(COLLECTIONS.installations).doc(INST_NORTE).set({ organizationId: DEMO_ORG, name: 'DEMO Planta Norte', location: 'Ubicación ficticia', description: 'Instalación ficticia para revisar la plataforma.', status: 'ACTIVO', createdAt: now, ...demo });
  await db.collection(COLLECTIONS.installations).doc(INST_SUR).set({ organizationId: DEMO_ORG, name: 'DEMO Planta Sur', location: 'Ubicación ficticia', description: 'Instalación ficticia para revisar la plataforma.', status: 'ACTIVO', createdAt: now, ...demo });
  log.push('organización e instalaciones DEMO');

  for (const [i, d] of DEMO_DEVICES.entries()) {
    const tpl = DEVICE_CATALOG.find((c) => c.id === d.from)!;
    const interval = tpl.expectedReportIntervalMinutes;
    const ref = db.collection(COLLECTIONS.devices).doc(d.id);
    const end = d.mode === 'offline' ? now - 6 * 60 * MIN : now;
    const readings: Reading[] = [];
    if (d.mode !== 'sin-token') {
      for (let ts = Math.floor((now - days * DAY) / (interval * MIN)) * interval * MIN; ts <= end; ts += interval * MIN) {
        readings.push({ ts, v: demoValues(d.from, ts, noise) });
      }
    }
    const last = readings[readings.length - 1];
    await ref.set({
      name: `DEMO ${tpl.name}${d.mode === 'sin-token' ? ' (sin conectar)' : ''}`,
      description: `Dispositivo FICTICIO (copia de ${tpl.name}). ${tpl.description}`,
      hardware: tpl.hardware,
      expectedReportIntervalMinutes: interval,
      organizationId: DEMO_ORG,
      installationId: d.installationId,
      credentialId: d.mode === 'sin-token' ? null : `demo000${i + 1}`,
      authUid: null,
      status: d.mode === 'sin-token' ? 'PENDIENTE_VINCULACION' : 'VINCULADO',
      staleFactor: 2,
      lastSeenAt: last ? last.ts : null,
      latest: last ? { ts: last.ts, values: last.v } : null,
      attributes: last ? attrsFor(d.from, now, noise) : {},
      sensors: tpl.sensors.map((s, k) => ({ ...s, id: `${d.id}-${s.telemetryKey}`, deviceId: d.id, organizationId: DEMO_ORG, order: k })),
      createdAt: now - days * DAY,
      updatedAt: now,
      ...demo,
    });
    const byDay = new Map<string, Reading[]>();
    for (const r of readings) byDay.set(dayKey(r.ts), [...(byDay.get(dayKey(r.ts)) ?? []), r]);
    const batch = db.batch();
    for (const [k, rs] of byDay) batch.set(ref.collection(COLLECTIONS.days).doc(k), { readings: rs, demo: true });
    await batch.commit();
    log.push(`${d.id}: ${readings.length} lecturas ficticias en ${byDay.size} días`);
  }

  // Usuarios por nivel
  const uids: Record<string, string> = {};
  if (auth && opts.usersBaseEmail) {
    for (const u of DEMO_USERS) {
      const email = demoUserEmail(opts.usersBaseEmail, u.tag);
      let uid: string;
      try {
        uid = (await auth.getUserByEmail(email)).uid;
        if (opts.password) await auth.updateUser(uid, { password: opts.password });
      } catch {
        uid = (await auth.createUser({ email, displayName: u.displayName, ...(opts.password ? { password: opts.password } : {}) })).uid;
      }
      uids[u.tag] = uid;
      await db.collection(COLLECTIONS.users).doc(uid).set({ email, displayName: u.displayName, globalRole: null, active: true, createdAt: now, createdInOrg: DEMO_ORG, ...demo });
      await db.collection(COLLECTIONS.memberships).doc(membershipId(DEMO_ORG, uid)).set({
        userId: uid, organizationId: DEMO_ORG, role: u.role, installationIds: u.installationIds, active: true, email, displayName: u.displayName, createdAt: now, ...demo,
      });
    }
    log.push(`${DEMO_USERS.length} usuarios DEMO (uno por nivel)`);
  }

  // Reglas de alerta (umbrales FICTICIOS, sin validación técnica)
  const rules = [
    { id: 'demo-regla-co', deviceId: 'demo-monitor-1', telemetryKey: 'CO_raw', name: 'DEMO · CO alto (umbral ficticio)', condition: 'GT', threshold: 600, severity: 'ADVERTENCIA', persistenceSamples: 2, notifyEmail: false, enabled: true },
    { id: 'demo-regla-mq135', deviceId: 'demo-monitor-2', telemetryKey: 'MQ135_mV', name: 'DEMO · MQ-135 elevado (umbral ficticio)', condition: 'GT', threshold: 2200, severity: 'CRITICA', persistenceSamples: 1, notifyEmail: true, enabled: true },
    { id: 'demo-regla-sin-datos', deviceId: 'demo-monitor-3', telemetryKey: null, name: 'DEMO · Sin datos del monitor de chimenea', condition: 'NO_DATA', threshold: null, severity: 'ADVERTENCIA', persistenceSamples: 1, notifyEmail: false, enabled: true },
    { id: 'demo-regla-pausada', deviceId: 'demo-monitor-2', telemetryKey: 'CH4_mV', name: 'DEMO · Metano (regla pausada)', condition: 'GT', threshold: 3000, severity: 'INFO', persistenceSamples: 3, notifyEmail: false, enabled: false },
  ];
  for (const { id, ...r } of rules) {
    await db.collection(COLLECTIONS.alertRules).doc(id).set({ ...r, organizationId: DEMO_ORG, createdAt: now - 10 * DAY, updatedAt: now - 10 * DAY, ...demo });
  }

  // Historial de eventos (el job de alertas abre/cierra los nuevos cada 15 min)
  const ack = uids['demo-operador'] ?? null;
  const ev = (id: string, e: Record<string, unknown>) =>
    db.collection(COLLECTIONS.alertEvents).doc(id).set({
      organizationId: DEMO_ORG, uncalibrated: true, acknowledgedAt: null, acknowledgedBy: null, closedAt: null, notificationStatus: 'NO_SOLICITADA', telemetryKey: null, value: null, ...e, ...demo,
    });
  await ev('demo-ev-1', { installationId: INST_NORTE, deviceId: 'demo-monitor-2', ruleId: 'demo-regla-mq135', type: 'UMBRAL', telemetryKey: 'MQ135_mV', severity: 'CRITICA', value: 2470, message: 'DEMO MONITOR#2 · MQ-135: 2470 mV > 2200 mV (lectura sin calibración)', dedupKey: 'demo:hist-1', status: 'CERRADA', createdAt: now - 3 * DAY, lastSeenAt: now - 3 * DAY + 40 * MIN, closedAt: now - 3 * DAY + 60 * MIN, notificationStatus: 'PENDIENTE_PROVEEDOR' });
  await ev('demo-ev-2', { installationId: INST_NORTE, deviceId: 'demo-monitor-2', ruleId: 'demo-regla-mq135', type: 'UMBRAL', telemetryKey: 'MQ135_mV', severity: 'CRITICA', value: 2455, message: 'DEMO MONITOR#2 · MQ-135: 2455 mV > 2200 mV (lectura sin calibración)', dedupKey: 'demo:hist-2', status: 'CERRADA', createdAt: now - DAY, lastSeenAt: now - DAY + 30 * MIN, acknowledgedAt: now - DAY + 10 * MIN, acknowledgedBy: ack, closedAt: now - DAY + 60 * MIN, notificationStatus: 'PENDIENTE_PROVEEDOR' });
  await ev('demo-ev-3', { installationId: INST_NORTE, deviceId: 'demo-monitor-1', ruleId: null, type: 'INTEGRACION', severity: 'INFO', uncalibrated: false, message: 'DEMO MONITOR#1: el equipo se reinició (evento ficticio de ejemplo).', dedupKey: 'demo:reinicio', status: 'ABIERTA', createdAt: now - 5 * 60 * MIN, lastSeenAt: now - 5 * 60 * MIN });
  await ev('demo-ev-4', { installationId: INST_SUR, deviceId: 'demo-monitor-3', ruleId: 'demo-regla-sin-datos', type: 'SIN_DATOS', severity: 'ADVERTENCIA', uncalibrated: false, message: 'DEMO MONITOR#3: sin datos recientes (DEMO · Sin datos del monitor de chimenea).', dedupKey: 'regla:demo-regla-sin-datos', status: 'ABIERTA', createdAt: now - 4 * 60 * MIN, lastSeenAt: now });

  // Auditoría
  const audit = [
    ['DEMO_CARGADO', null],
    ['DISPOSITIVO_CREADO', 'demo-monitor-4'],
    ['REGLA_CREADA', 'demo-regla-co'],
  ] as const;
  for (const [i, [action, target]] of audit.entries()) {
    await db.collection(COLLECTIONS.auditLogs).doc(`demo-audit-${i + 1}`).set({ actorId: 'demo', organizationId: DEMO_ORG, action, target, details: { nota: 'Registro ficticio' }, timestamp: now - (3 - i) * 60 * MIN, ...demo });
  }
  log.push('4 reglas, 4 eventos de alerta y 3 registros de auditoría DEMO');
  return log;
}

/* ---------------- Simulación continua (cada 15 min) ---------------- */

/** Añade una lectura ficticia a los dispositivos DEMO "en línea" si toca según su intervalo. No hace nada si no hay datos DEMO. */
export async function tickDemo(db: Firestore, now = Date.now()) {
  const org = await db.collection(COLLECTIONS.organizations).doc(DEMO_ORG).get();
  if (!org.exists) return 0;
  const noise = rng(now % 1_000_000_007);
  let added = 0;
  for (const d of DEMO_DEVICES.filter((x) => x.mode === 'live')) {
    const ref = db.collection(COLLECTIONS.devices).doc(d.id);
    const snap = await ref.get();
    if (!snap.exists) continue;
    const interval = (snap.get('expectedReportIntervalMinutes') as number) ?? 30;
    const last = (snap.get('lastSeenAt') as number | null) ?? 0;
    if (now - last < interval * MIN - 2 * MIN) continue;
    const r: Reading = { ts: now, v: demoValues(d.from, now, noise) };
    const dayRef = ref.collection(COLLECTIONS.days).doc(dayKey(now));
    await db.runTransaction(async (tx) => {
      const day = await tx.get(dayRef);
      const readings = ((day.data()?.readings as Reading[]) ?? []).concat(r);
      tx.set(dayRef, { readings, demo: true });
      tx.update(ref, { latest: { ts: now, values: r.v }, lastSeenAt: now, 'attributes.uptime_s': Math.round((now % (7 * DAY)) / 1000) });
    });
    added++;
  }
  return added;
}

/* ---------------- Borrado ---------------- */

export async function purgeDemo(db: Firestore, auth: Auth | null) {
  const counts: Record<string, number> = {};
  const del = async (col: string, docs: FirebaseFirestore.QueryDocumentSnapshot[] | FirebaseFirestore.DocumentReference[]) => {
    for (let i = 0; i < docs.length; i += 400) {
      const b = db.batch();
      for (const d of docs.slice(i, i + 400)) b.delete('ref' in d ? d.ref : d);
      await b.commit();
    }
    counts[col] = (counts[col] ?? 0) + docs.length;
  };

  // Dispositivos DEMO y su histórico
  const devs = await db.collection(COLLECTIONS.devices).where('organizationId', '==', DEMO_ORG).get();
  for (const dv of devs.docs) await del('días', await dv.ref.collection(COLLECTIONS.days).listDocuments());
  await del('dispositivos', devs.docs);
  for (const col of [COLLECTIONS.alertRules, COLLECTIONS.alertEvents, COLLECTIONS.reports, COLLECTIONS.auditLogs, COLLECTIONS.installations, COLLECTIONS.memberships]) {
    await del(col, (await db.collection(col).where('organizationId', '==', DEMO_ORG).get()).docs);
  }
  // Usuarios DEMO (perfil + cuenta de acceso) y cuentas de dispositivos DEMO
  const users = await db.collection(COLLECTIONS.users).where('demo', '==', true).get();
  if (auth) {
    const authUids = users.docs.map((d) => d.id);
    let page: string | undefined;
    do {
      const res = await auth.listUsers(1000, page);
      for (const u of res.users) if (u.email && /^demo-monitor-[^@]+@dispositivos\./.test(u.email)) authUids.push(u.uid);
      page = res.pageToken;
    } while (page);
    if (authUids.length) await auth.deleteUsers(authUids);
    counts['cuentas de acceso'] = authUids.length;
  }
  await del(COLLECTIONS.users, users.docs);
  await db.collection(COLLECTIONS.organizations).doc(DEMO_ORG).delete();
  counts.organizations = 1;
  return counts;
}

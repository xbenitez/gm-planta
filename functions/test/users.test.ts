import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { auth, buildTestApp } from './helpers';

describe('Módulo de usuarios por niveles', () => {
  it('admin de cliente lista solo usuarios de su organización', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).get('/api/admin/users').set(auth('admin-a'));
    expect(res.status).toBe(200);
    const uids = res.body.map((u: { uid: string }) => u.uid);
    expect(uids).toContain('viewer-a');
    expect(uids).not.toContain('admin-b');
    expect((await request(app).get('/api/admin/users?organizationId=org-b').set(auth('admin-a'))).status).toBe(403);
  });

  it('operador no puede ver ni gestionar usuarios', async () => {
    const { app } = await buildTestApp();
    expect((await request(app).get('/api/admin/users').set(auth('oper-a'))).status).toBe(403);
  });

  it('admin de cliente crea un Operador y recibe enlace para definir contraseña', async () => {
    const { app, store, identity } = await buildTestApp();
    const res = await request(app)
      .post('/api/admin/users')
      .set(auth('admin-a'))
      .send({ email: 'Nuevo@Cliente.com', displayName: 'Nuevo Operador', organizationId: 'org-a', role: 'OPERADOR' });
    expect(res.status).toBe(201);
    expect(res.body.user.memberships[0]).toMatchObject({ organizationId: 'org-a', role: 'OPERADOR' });
    expect(res.body.passwordSetupLink).toContain('reset');
    expect(identity.created).toEqual(['nuevo@cliente.com']);
    expect(store.audit.some((a) => a.action === 'USUARIO_CREADO')).toBe(true);
  });

  it('no puede asignar un nivel igual o superior al propio', async () => {
    const { app } = await buildTestApp();
    for (const role of ['ADMIN_CLIENTE', 'SUPERADMIN']) {
      const res = await request(app)
        .post('/api/admin/users')
        .set(auth('admin-a'))
        .send({ email: `x-${role}@c.com`, displayName: 'X X', organizationId: 'org-a', role });
      expect(res.status).toBe(403);
    }
  });

  it('no puede crear usuarios en otra organización', async () => {
    const { app } = await buildTestApp();
    const res = await request(app)
      .post('/api/admin/users')
      .set(auth('admin-a'))
      .send({ email: 'y@c.com', displayName: 'Y Y', organizationId: 'org-b', role: 'VISUALIZADOR' });
    expect(res.status).toBe(403);
  });

  it('cambia el nivel de un usuario inferior y restringe instalaciones', async () => {
    const { app } = await buildTestApp();
    const res = await request(app)
      .put('/api/admin/users/viewer-a/memberships/org-a')
      .set(auth('admin-a'))
      .send({ role: 'OPERADOR', installationIds: ['inst-a1'] });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ role: 'OPERADOR', installationIds: ['inst-a1'] });
    const bad = await request(app)
      .put('/api/admin/users/viewer-a/memberships/org-a')
      .set(auth('admin-a'))
      .send({ role: 'VISUALIZADOR', installationIds: ['inst-b1'] });
    expect(bad.status).toBe(400);
  });

  it('no puede modificar a un par ni a sí mismo', async () => {
    const { app, store } = await buildTestApp();
    await store.upsertUser({ uid: 'admin-a2', email: 'a2@t', displayName: 'a2', globalRole: null, active: true, createdAt: 0 });
    await store.upsertMembership({ userId: 'admin-a2', organizationId: 'org-a', role: 'ADMIN_CLIENTE', installationIds: null, active: true, createdAt: 0 });
    expect((await request(app).put('/api/admin/users/admin-a2/memberships/org-a').set(auth('admin-a')).send({ role: 'VISUALIZADOR' })).status).toBe(403);
    expect((await request(app).patch('/api/admin/users/admin-a2').set(auth('admin-a')).send({ active: false })).status).toBe(403);
    expect((await request(app).put('/api/admin/users/admin-a/memberships/org-a').set(auth('admin-a')).send({ role: 'VISUALIZADOR' })).status).toBe(403);
    expect((await request(app).patch('/api/admin/users/admin-a').set(auth('admin-a')).send({ active: false })).status).toBe(403);
  });

  it('desactiva un usuario: pierde el acceso inmediatamente', async () => {
    const { app, identity } = await buildTestApp();
    const res = await request(app).patch('/api/admin/users/viewer-a').set(auth('admin-a')).send({ active: false });
    expect(res.status).toBe(200);
    expect(identity.disabled.has('viewer-a')).toBe(true);
    expect((await request(app).get('/api/devices').set(auth('viewer-a'))).status).toBe(403);
  });

  it('retira el acceso a una organización', async () => {
    const { app } = await buildTestApp();
    expect((await request(app).delete('/api/admin/users/viewer-a/memberships/org-a').set(auth('admin-a'))).status).toBe(204);
    const devices = await request(app).get('/api/devices').set(auth('viewer-a'));
    expect(devices.status).toBe(403);
  });

  it('superadmin crea administradores de cliente y concede nivel global', async () => {
    const { app } = await buildTestApp();
    const res = await request(app)
      .post('/api/admin/users')
      .set(auth('super'))
      .send({ email: 'admin@b.com', displayName: 'Admin B2', organizationId: 'org-b', role: 'ADMIN_CLIENTE' });
    expect(res.status).toBe(201);
    expect((await request(app).put('/api/admin/users/admin-b/superadmin').set(auth('super')).send({ value: true })).status).toBe(200);
    expect((await request(app).put('/api/admin/users/viewer-a/superadmin').set(auth('admin-a')).send({ value: true })).status).toBe(403);
  });

  it('matriz de niveles indica los niveles asignables', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).get('/api/roles').set(auth('admin-a'));
    expect(res.body.assignableRoles).toEqual(['OPERADOR', 'VISUALIZADOR']);
    expect(res.body.roles.map((r: { role: string }) => r.role)).toEqual(['SUPERADMIN', 'ADMIN_CLIENTE', 'OPERADOR', 'VISUALIZADOR']);
  });
});

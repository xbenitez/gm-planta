/**
 * Módulo de usuarios por niveles: alta, cambio de nivel, restricción por
 * instalación, activación/desactivación y retiro de acceso.
 * La UI solo ofrece los niveles que el servidor indica como asignables;
 * el backend vuelve a validar la jerarquía en cada operación.
 */
import { Copy, Plus, UserCog, UserMinus, UserX, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { ROLE_DEFINITIONS, type Role } from '@shared/roles';
import type { Installation, ManagedUser, Membership, Organization } from '@shared/types';
import { useAuth } from '@/contexts/AuthContext';
import { useAsync } from '@/hooks/useAsync';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Label, Select, Switch } from '@/components/ui/input';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States';

const ROLE_VARIANT: Record<Role, 'danger' | 'default' | 'warn' | 'muted'> = { SUPERADMIN: 'danger', ADMIN_CLIENTE: 'default', OPERADOR: 'warn', VISUALIZADOR: 'muted' };

function InstallationPicker({ installations, value, onChange }: { installations: Installation[]; value: string[] | null; onChange: (v: string[] | null) => void }) {
  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <div className="flex items-center justify-between">
        <span className="text-sm">Acceso a todas las instalaciones</span>
        <Switch checked={value === null} onChange={(all) => onChange(all ? null : [])} label="Todas las instalaciones" />
      </div>
      {value !== null && (
        <div className="space-y-1">
          {installations.map((i) => (
            <label key={i.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="accent-[var(--gm-primary)]" checked={value.includes(i.id)} onChange={(e) => onChange(e.target.checked ? [...value, i.id] : value.filter((x) => x !== i.id))} />
              {i.name}
            </label>
          ))}
          {installations.length === 0 && <p className="text-xs text-muted">La organización no tiene instalaciones.</p>}
        </div>
      )}
    </div>
  );
}

export function UsersAdmin() {
  const { api, has, me } = useAuth();
  const roles = useAsync(() => api.getRoles(), [api]);
  const orgs = useAsync(() => api.listOrganizations(), [api]);
  const insts = useAsync(() => api.listInstallations(), [api]);
  const [orgFilter, setOrgFilter] = useState('');
  const users = useAsync(() => api.listUsers(orgFilter || undefined), [api, orgFilter]);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<{ user: ManagedUser; membership: Membership | null } | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const assignable = roles.data?.assignableRoles ?? [];
  const canManage = has('users:manage');
  const orgName = (id: string) => orgs.data?.find((o) => o.id === id)?.name ?? id;

  const act = async (fn: () => Promise<unknown>) => {
    setErr(null);
    try {
      await fn();
      users.reload();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="w-full sm:w-64">
          <Label htmlFor="u-org">Organización</Label>
          <Select id="u-org" value={orgFilter} onChange={(e) => setOrgFilter(e.target.value)}>
            <option value="">Todas las autorizadas</option>
            {orgs.data?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </Select>
        </div>
        {canManage && assignable.length > 0 && <Button onClick={() => setCreating(true)}><Plus /> Nuevo usuario</Button>}
      </div>
      <p className="text-xs text-muted">
        Usted puede asignar: {assignable.length ? assignable.map((r) => ROLE_DEFINITIONS[r].label).join(', ') : 'ningún nivel'}. Solo se gestionan usuarios de nivel inferior al propio.
      </p>
      {err && <p className="text-sm text-danger" role="alert">{err}</p>}
      {link && (
        <div className="rounded-lg border border-ok/30 bg-ok/10 p-3 text-sm">
          <p className="font-medium text-ok">Usuario creado.</p>
          <p className="mt-1 text-xs text-muted">Comparta este enlace de forma segura para que el usuario defina su contraseña (no se envía automáticamente):</p>
          <div className="mt-2 flex gap-2">
            <Input readOnly value={link} className="font-mono text-xs" />
            <Button size="sm" variant="secondary" onClick={() => void navigator.clipboard?.writeText(link)}><Copy /> Copiar</Button>
            <Button size="sm" variant="ghost" onClick={() => setLink(null)}>Cerrar</Button>
          </div>
        </div>
      )}
      {users.loading && <LoadingState />}
      {users.error && <ErrorState error={users.error} onRetry={users.reload} />}
      {users.data && users.data.length === 0 && <EmptyState title="Sin usuarios" />}
      {users.data && users.data.length > 0 && (
        <Card>
          <Table>
            <THead><tr><TH>Usuario</TH><TH>Nivel por organización</TH><TH>Instalaciones</TH><TH>Estado</TH><TH /></tr></THead>
            <TBody>
              {users.data.map((u) => {
                const self = u.uid === me?.uid;
                return (
                  <TR key={u.uid}>
                    <TD>
                      <div className="font-medium">{u.displayName}{self && <span className="ml-2 text-xs text-muted">(usted)</span>}</div>
                      <div className="text-xs text-muted">{u.email}</div>
                    </TD>
                    <TD>
                      <div className="flex flex-wrap gap-1">
                        {u.globalRole && <Badge variant="danger">{ROLE_DEFINITIONS.SUPERADMIN.label} (global)</Badge>}
                        {u.memberships.map((m) => (
                          <Badge key={m.organizationId} variant={m.active ? ROLE_VARIANT[m.role] : 'muted'}>
                            {ROLE_DEFINITIONS[m.role].label} · {orgName(m.organizationId)}{!m.active && ' (suspendido)'}
                          </Badge>
                        ))}
                      </div>
                    </TD>
                    <TD className="text-xs text-muted">
                      {u.memberships.map((m) => (m.installationIds === null ? 'Todas' : m.installationIds.map((id) => insts.data?.find((i) => i.id === id)?.name ?? id).join(', ') || 'Ninguna')).join(' · ') || '—'}
                    </TD>
                    <TD><Badge variant={u.active ? 'ok' : 'muted'}>{u.active ? 'Activo' : 'Desactivado'}</Badge></TD>
                    <TD className="whitespace-nowrap text-right">
                      {canManage && !self && (
                        <div className="flex justify-end gap-1">
                          {u.memberships.map((m) =>
                            assignable.includes(m.role) ? (
                              <Button key={m.organizationId} size="sm" variant="ghost" title={`Cambiar nivel en ${orgName(m.organizationId)}`} onClick={() => setEditing({ user: u, membership: m })}><UserCog /></Button>
                            ) : null,
                          )}
                          {!u.globalRole && u.memberships.every((m) => assignable.includes(m.role)) && u.memberships.length > 0 && (
                            <>
                              <Button size="sm" variant="ghost" title={u.active ? 'Desactivar usuario' : 'Activar usuario'} onClick={() => void act(() => api.updateUser(u.uid, { active: !u.active }))}>
                                {u.active ? <UserX /> : <UserCheck />}
                              </Button>
                              {orgFilter && (
                                <Button size="sm" variant="ghost" title="Retirar acceso a esta organización" onClick={() => void act(() => api.removeMembership(u.uid, orgFilter))}><UserMinus /></Button>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </Card>
      )}

      <Dialog open={creating} onClose={() => setCreating(false)} title="Nuevo usuario">
        {creating && orgs.data && insts.data && (
          <CreateUserForm
            organizations={orgs.data}
            installations={insts.data}
            assignable={assignable}
            onCancel={() => setCreating(false)}
            onSubmit={async (p) => {
              const r = await api.createUser(p);
              setCreating(false);
              setLink(r.passwordSetupLink);
              users.reload();
            }}
          />
        )}
      </Dialog>

      <Dialog open={!!editing} onClose={() => setEditing(null)} title="Cambiar nivel de acceso">
        {editing?.membership && insts.data && (
          <EditMembershipForm
            user={editing.user}
            membership={editing.membership}
            installations={insts.data.filter((i) => i.organizationId === editing.membership!.organizationId)}
            assignable={assignable.filter((r) => r !== 'SUPERADMIN')}
            onCancel={() => setEditing(null)}
            onSubmit={async (p) => {
              await api.setMembership(editing.user.uid, editing.membership!.organizationId, p);
              setEditing(null);
              users.reload();
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

function CreateUserForm({ organizations, installations, assignable, onSubmit, onCancel }: {
  organizations: Organization[]; installations: Installation[]; assignable: Role[];
  onSubmit: (p: { email: string; displayName: string; organizationId: string; role: Role; installationIds: string[] | null }) => Promise<void>; onCancel: () => void;
}) {
  const [email, setEmail] = useState('');
  const [displayName, setName] = useState('');
  const [organizationId, setOrg] = useState(organizations[0]?.id ?? '');
  const [role, setRole] = useState<Role>(assignable[assignable.length - 1] ?? 'VISUALIZADOR');
  const [installationIds, setInst] = useState<string[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setErr(null);
      try { await onSubmit({ email, displayName, organizationId, role, installationIds: role === 'SUPERADMIN' ? null : installationIds }); } catch (e2) { setErr((e2 as Error).message); } finally { setBusy(false); }
    }}>
      <div><Label htmlFor="nu-name">Nombre</Label><Input id="nu-name" required minLength={2} value={displayName} onChange={(e) => setName(e.target.value)} /></div>
      <div><Label htmlFor="nu-email">Correo</Label><Input id="nu-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <div className="grid grid-cols-2 gap-3">
        <div><Label htmlFor="nu-org">Organización</Label>
          <Select id="nu-org" value={organizationId} onChange={(e) => { setOrg(e.target.value); setInst(null); }}>{organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select>
        </div>
        <div><Label htmlFor="nu-role">Nivel</Label>
          <Select id="nu-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>{assignable.map((r) => <option key={r} value={r}>{ROLE_DEFINITIONS[r].label}</option>)}</Select>
        </div>
      </div>
      <p className="text-xs text-muted">{ROLE_DEFINITIONS[role].description}</p>
      {role !== 'SUPERADMIN' && <InstallationPicker installations={installations.filter((i) => i.organizationId === organizationId)} value={installationIds} onChange={setInst} />}
      {err && <p className="text-sm text-danger">{err}</p>}
      <div className="flex justify-end gap-2 pt-2"><Button variant="ghost" onClick={onCancel}>Cancelar</Button><Button type="submit" disabled={busy}>{busy ? 'Creando…' : 'Crear usuario'}</Button></div>
    </form>
  );
}

function EditMembershipForm({ user, membership, installations, assignable, onSubmit, onCancel }: {
  user: ManagedUser; membership: Membership; installations: Installation[]; assignable: Role[];
  onSubmit: (p: { role: Role; installationIds: string[] | null; active: boolean }) => Promise<void>; onCancel: () => void;
}) {
  const [role, setRole] = useState<Role>(membership.role);
  const [installationIds, setInst] = useState<string[] | null>(membership.installationIds);
  const [active, setActive] = useState(membership.active);
  const [err, setErr] = useState<string | null>(null);
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault(); setErr(null);
      try { await onSubmit({ role, installationIds, active }); } catch (e2) { setErr((e2 as Error).message); }
    }}>
      <p className="text-sm">{user.displayName} <span className="text-muted">· {user.email}</span></p>
      <div><Label htmlFor="em-role">Nivel</Label>
        <Select id="em-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>{assignable.map((r) => <option key={r} value={r}>{ROLE_DEFINITIONS[r].label}</option>)}</Select>
        <p className="mt-1 text-xs text-muted">{ROLE_DEFINITIONS[role].description}</p>
      </div>
      <InstallationPicker installations={installations} value={installationIds} onChange={setInst} />
      <div className="flex items-center justify-between rounded-lg border border-border p-3"><span className="text-sm">Acceso activo en esta organización</span><Switch checked={active} onChange={setActive} label="Acceso activo" /></div>
      {err && <p className="text-sm text-danger">{err}</p>}
      <div className="flex justify-end gap-2 pt-2"><Button variant="ghost" onClick={onCancel}>Cancelar</Button><Button type="submit">Guardar</Button></div>
    </form>
  );
}

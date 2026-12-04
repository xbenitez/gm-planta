import { Ban, KeyRound, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import type { DeviceWithSensors } from '@shared/types';
import { useAuth } from '@/contexts/AuthContext';
import { useInstallations } from '@/contexts/InstallationContext';
import { useAsync } from '@/hooks/useAsync';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States';
import { Tabs } from '@/components/ui/tabs';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Input, Label, Select } from '@/components/ui/input';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { UsersAdmin } from '@/components/admin/UsersAdmin';
import { AccessLevelsMatrix } from '@/components/admin/AccessLevelsMatrix';
import { DeviceForm } from '@/components/admin/DeviceForm';
import { DeviceCredentialView } from '@/components/admin/DeviceCredentialDialog';
import type { DeviceCredential } from '@/services/api/types';
import { formatDateTime } from '@/utils/format';

type Tab = 'users' | 'levels' | 'devices' | 'clients' | 'audit';

export function AdminPage() {
  const { has } = useAuth();
  const items: Array<{ value: Tab; label: string; hidden?: boolean }> = [
    { value: 'users', label: 'Usuarios', hidden: !has('users:view') },
    { value: 'levels', label: 'Niveles de acceso', hidden: !has('users:view') },
    { value: 'devices', label: 'Dispositivos', hidden: !has('devices:manage') },
    { value: 'clients', label: 'Clientes e instalaciones', hidden: !has('installations:manage') && !has('clients:manage') },
    { value: 'audit', label: 'Auditoría', hidden: !has('audit:view') },
  ];
  const [tab, setTab] = useState<Tab>(items.find((i) => !i.hidden)?.value ?? 'users');
  return (
    <div className="space-y-5">
      <PageHeader title="Administración" description="Gestión de usuarios por niveles, clientes, instalaciones, dispositivos y sensores." />
      <Tabs value={tab} onChange={setTab} items={items} />
      {tab === 'users' && has('users:view') && <UsersAdmin />}
      {tab === 'levels' && has('users:view') && <AccessLevelsMatrix />}
      {tab === 'devices' && has('devices:manage') && <DevicesAdmin />}
      {tab === 'clients' && <ClientsAdmin />}
      {tab === 'audit' && has('audit:view') && <AuditLog />}
    </div>
  );
}

function DevicesAdmin() {
  const { api } = useAuth();
  const devices = useAsync(() => api.listDevices(), [api]);
  const orgs = useAsync(() => api.listOrganizations(), [api]);
  const insts = useAsync(() => api.listInstallations(), [api]);
  const [editing, setEditing] = useState<DeviceWithSensors | 'new' | null>(null);
  const [credential, setCredential] = useState<DeviceCredential | null>(null);
  const [confirm, setConfirm] = useState<{ device: DeviceWithSensors; action: 'issue' | 'revoke' } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  if (devices.loading || orgs.loading || insts.loading) return <LoadingState />;
  if (devices.error) return <ErrorState error={devices.error} onRetry={devices.reload} />;

  const runCredential = async () => {
    if (!confirm) return;
    setMsg(null);
    try {
      if (confirm.action === 'issue') setCredential(await api.issueDeviceCredential(confirm.device.id));
      else await api.revokeDeviceCredential(confirm.device.id);
      devices.reload();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setConfirm(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">Registre un dispositivo con su ID y genere su token. El firmware usa ambos para enviar datos directamente a la plataforma.</p>
        <Button onClick={() => setEditing('new')}><Plus /> Agregar dispositivo</Button>
      </div>
      {msg && <p className="text-sm text-danger" role="alert">{msg}</p>}
      <Card>
        <Table>
          <THead><tr><TH>Dispositivo</TH><TH>ID</TH><TH>Cliente / instalación</TH><TH>Credencial</TH><TH>Última conexión</TH><TH>Variables</TH><TH /></tr></THead>
          <TBody>
            {devices.data?.map((d) => (
              <TR key={d.id}>
                <TD><div className="font-mono font-semibold">{d.name}</div><div className="text-xs text-muted">{d.expectedReportIntervalMinutes ? `cada ${d.expectedReportIntervalMinutes} min` : 'frecuencia sin verificar'}</div></TD>
                <TD className="font-mono text-xs">{d.id}</TD>
                <TD className="text-xs">{d.organizationName}<div className="text-muted">{d.installationName}</div></TD>
                <TD>
                  {d.status === 'INACTIVO' ? <Badge variant="muted">Inactivo</Badge>
                    : d.credentialId ? <Badge variant="ok" title={`Credencial ${d.credentialId}`}>Token emitido</Badge>
                    : <Badge variant="warn">Sin token</Badge>}
                </TD>
                <TD className="text-xs">{d.lastSeenAt ? formatDateTime(d.lastSeenAt) : <span className="text-muted">Nunca</span>}</TD>
                <TD className="text-xs">{d.sensors.length}</TD>
                <TD className="text-right whitespace-nowrap">
                  <Button size="sm" variant="secondary" onClick={() => setConfirm({ device: d, action: 'issue' })}><KeyRound /> {d.credentialId ? 'Nuevo token' : 'Generar token'}</Button>
                  {d.credentialId && <Button size="icon" variant="ghost" aria-label={`Revocar token de ${d.name}`} title="Revocar token" onClick={() => setConfirm({ device: d, action: 'revoke' })}><Ban /></Button>}
                  <Button size="icon" variant="ghost" onClick={() => setEditing(d)} aria-label={`Editar ${d.name}`}><Pencil /></Button>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
        {!devices.data?.length && <div className="p-6"><EmptyState title="Sin dispositivos">Agregue el primero con su ID.</EmptyState></div>}
      </Card>
      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Agregar dispositivo' : `Configurar ${editing?.name ?? ''}`} className="sm:max-w-3xl">
        {editing !== null && orgs.data && insts.data && (
          <DeviceForm
            device={editing === 'new' ? undefined : editing}
            organizations={orgs.data}
            installations={insts.data}
            onCancel={() => setEditing(null)}
            onSubmit={async (p) => {
              if (editing === 'new') await api.createDevice(p);
              else {
                const { organizationId: _o, id: _i, ...patch } = p;
                await api.updateDevice(editing.id, patch);
              }
              setEditing(null);
              devices.reload();
            }}
          />
        )}
      </Dialog>
      <Dialog open={confirm !== null} onClose={() => setConfirm(null)} title={confirm?.action === 'revoke' ? 'Revocar token' : 'Generar token'}>
        {confirm && (
          <div className="space-y-4 text-sm">
            <p>
              {confirm.action === 'revoke'
                ? `${confirm.device.name} dejará de poder enviar datos hasta que se le genere un token nuevo.`
                : confirm.device.credentialId
                  ? `Se generará un token nuevo para ${confirm.device.name}. El token anterior dejará de funcionar y habrá que actualizar el firmware.`
                  : `Se generará el token de ${confirm.device.name} para copiarlo en su firmware.`}
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirm(null)}>Cancelar</Button>
              <Button variant={confirm.action === 'revoke' ? 'danger' : 'default'} onClick={() => void runCredential()}>{confirm.action === 'revoke' ? 'Revocar' : 'Generar'}</Button>
            </div>
          </div>
        )}
      </Dialog>
      <Dialog open={credential !== null} onClose={() => setCredential(null)} title="Token del dispositivo" className="sm:max-w-2xl">
        {credential && <DeviceCredentialView credential={credential} onClose={() => setCredential(null)} />}
      </Dialog>
    </div>
  );
}

function ClientsAdmin() {
  const { api, has } = useAuth();
  const { reload: reloadInst } = useInstallations();
  const orgs = useAsync(() => api.listOrganizations(), [api]);
  const insts = useAsync(() => api.listInstallations(), [api]);
  const [clientName, setClientName] = useState('');
  const [inst, setInst] = useState({ organizationId: '', name: '', location: '', description: '' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: ok });
      orgs.reload();
      insts.reload();
      reloadInst();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {has('clients:manage') && (
        <Card>
          <CardHeader><CardTitle>Nuevo cliente</CardTitle><CardDescription>Organización independiente con sus propias instalaciones y usuarios.</CardDescription></CardHeader>
          <CardContent>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => api.createClient(clientName), 'Cliente creado.').then(() => setClientName('')); }}>
              <Input required minLength={2} placeholder="Nombre del cliente" value={clientName} onChange={(e) => setClientName(e.target.value)} />
              <Button type="submit"><Plus /> Crear</Button>
            </form>
          </CardContent>
        </Card>
      )}
      {has('installations:manage') && (
        <Card>
          <CardHeader><CardTitle>Nueva instalación</CardTitle></CardHeader>
          <CardContent>
            <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void run(() => api.createInstallation(inst), 'Instalación creada.'); }}>
              <div><Label htmlFor="ni-org">Cliente</Label>
                <Select id="ni-org" required value={inst.organizationId} onChange={(e) => setInst({ ...inst, organizationId: e.target.value })}>
                  <option value="">Seleccione…</option>{orgs.data?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </Select>
              </div>
              <Input required minLength={2} placeholder="Nombre" value={inst.name} onChange={(e) => setInst({ ...inst, name: e.target.value })} />
              <Input placeholder="Ubicación" value={inst.location} onChange={(e) => setInst({ ...inst, location: e.target.value })} />
              <Input placeholder="Descripción" value={inst.description} onChange={(e) => setInst({ ...inst, description: e.target.value })} />
              <Button type="submit"><Plus /> Crear instalación</Button>
            </form>
          </CardContent>
        </Card>
      )}
      {msg && <p className={`text-sm lg:col-span-2 ${msg.ok ? 'text-ok' : 'text-danger'}`}>{msg.text}</p>}
      <Card className="lg:col-span-2">
        <CardHeader><CardTitle>Clientes e instalaciones</CardTitle></CardHeader>
        <CardContent>
          {orgs.loading && <LoadingState />}
          {orgs.data?.length === 0 && <EmptyState title="Sin clientes" />}
          <ul className="space-y-3">
            {orgs.data?.map((o) => (
              <li key={o.id}>
                <div className="font-medium">{o.name} <Badge variant={o.status === 'ACTIVO' ? 'ok' : 'muted'} className="ml-2">{o.status === 'ACTIVO' ? 'Activo' : 'Inactivo'}</Badge></div>
                <ul className="ml-4 mt-1 list-disc pl-4 text-sm text-muted">
                  {insts.data?.filter((i) => i.organizationId === o.id).map((i) => <li key={i.id}>{i.name}{i.location ? ` · ${i.location}` : ''}</li>)}
                </ul>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

function AuditLog() {
  const { api } = useAuth();
  const q = useAsync(() => api.listAudit(), [api]);
  if (q.loading) return <LoadingState />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  if (!q.data?.length) return <EmptyState title="Sin registros de auditoría" />;
  return (
    <Card>
      <Table>
        <THead><tr><TH>Fecha</TH><TH>Acción</TH><TH>Actor</TH><TH>Objetivo</TH><TH>Detalle</TH></tr></THead>
        <TBody>
          {q.data.map((a) => (
            <TR key={a.id}>
              <TD className="whitespace-nowrap text-xs">{formatDateTime(a.timestamp, true)}</TD>
              <TD className="text-xs font-medium">{a.action}</TD>
              <TD className="font-mono text-[11px]">{a.actorId}</TD>
              <TD className="font-mono text-[11px]">{a.target ?? '—'}</TD>
              <TD className="max-w-80 truncate font-mono text-[11px] text-muted">{JSON.stringify(a.details)}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </Card>
  );
}

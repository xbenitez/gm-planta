import { Check, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import type { AlertEvent, AlertRule } from '@shared/types';
import { useAuth } from '@/contexts/AuthContext';
import { useRefresh } from '@/contexts/RefreshContext';
import { useAsync } from '@/hooks/useAsync';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States';
import { SeverityBadge } from '@/components/common/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { Tabs } from '@/components/ui/tabs';
import { AlertRuleForm } from '@/components/alerts/AlertRuleForm';
import { SafetyDisclaimer } from '@/components/common/Disclaimer';
import { formatDateTime } from '@/utils/format';

const TYPE_LABEL: Record<AlertEvent['type'], string> = { UMBRAL: 'Umbral', SIN_DATOS: 'Ausencia de datos', INTEGRACION: 'Error de integración', TENDENCIA: 'Tendencia' };
const STATUS: Record<AlertEvent['status'], ['danger' | 'warn' | 'muted', string]> = { ABIERTA: ['danger', 'Abierta'], CONFIRMADA: ['warn', 'Confirmada'], CERRADA: ['muted', 'Cerrada'] };
const COND: Record<AlertRule['condition'], string> = { GT: '>', GTE: '≥', LT: '<', LTE: '≤', NO_DATA: 'Sin datos' };
const NOTIF: Record<AlertEvent['notificationStatus'], string> = { NO_SOLICITADA: '—', PENDIENTE_PROVEEDOR: 'Pendiente de proveedor', ENVIADA: 'Enviada', ERROR: 'Error de envío' };

export function AlertsPage() {
  const { api, has } = useAuth();
  const { signal } = useRefresh();
  const [tab, setTab] = useState<'events' | 'rules'>('events');
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const [editing, setEditing] = useState<AlertRule | 'new' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const events = useAsync(() => api.listAlerts(filter === 'open' ? { status: ['ABIERTA', 'CONFIRMADA'] } : {}), [api, filter, signal], { poll: true });
  const rules = useAsync(() => api.listAlertRules(), [api, signal], { enabled: tab === 'rules' });
  const devices = useAsync(() => api.listDevices(), [api]);
  const devName = (id: string) => devices.data?.find((d) => d.id === id)?.name ?? id;

  const ack = async (id: string) => {
    setActionError(null);
    try {
      await api.acknowledgeAlert(id);
      events.reload();
    } catch (e) {
      setActionError((e as Error).message);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Alertas"
        description="Eventos, advertencias y configuración de umbrales. Las reglas se evalúan automáticamente cada ~15 minutos."
        actions={tab === 'rules' && has('alerts:configure') && <Button onClick={() => setEditing('new')} disabled={!devices.data?.length}><Plus /> Nueva regla</Button>}
      />
      <Tabs value={tab} onChange={setTab} items={[{ value: 'events', label: 'Eventos' }, { value: 'rules', label: 'Reglas de alerta' }]} />
      {actionError && <p className="text-sm text-danger">{actionError}</p>}

      {tab === 'events' && (
        <>
          <div className="flex gap-2">
            <Button size="sm" variant={filter === 'open' ? 'default' : 'secondary'} onClick={() => setFilter('open')}>Activas</Button>
            <Button size="sm" variant={filter === 'all' ? 'default' : 'secondary'} onClick={() => setFilter('all')}>Historial completo</Button>
          </div>
          {events.loading && <LoadingState />}
          {events.error && <ErrorState error={events.error} onRetry={events.reload} />}
          {events.data && events.data.length === 0 && <EmptyState title={filter === 'open' ? 'Sin alertas activas' : 'Sin eventos registrados'} />}
          {events.data && events.data.length > 0 && (
            <Card>
              <Table>
                <THead>
                  <tr><TH>Fecha</TH><TH>Dispositivo</TH><TH>Tipo</TH><TH>Detalle</TH><TH>Severidad</TH><TH>Estado</TH><TH>Correo</TH><TH /></tr>
                </THead>
                <TBody>
                  {events.data.map((e) => (
                    <TR key={e.id}>
                      <TD className="whitespace-nowrap text-xs">{formatDateTime(e.createdAt)}<div className="text-muted">últ. {formatDateTime(e.lastSeenAt)}</div></TD>
                      <TD className="font-mono text-xs">{devName(e.deviceId)}</TD>
                      <TD className="text-xs">{TYPE_LABEL[e.type]}</TD>
                      <TD className="min-w-64 text-xs">
                        {e.message}
                        {e.uncalibrated && <div className="mt-1"><Badge variant="warn">Lectura sin calibración</Badge></div>}
                      </TD>
                      <TD><SeverityBadge severity={e.severity} /></TD>
                      <TD><Badge variant={STATUS[e.status][0]}>{STATUS[e.status][1]}</Badge>{e.acknowledgedAt && <div className="mt-1 text-[11px] text-muted">{formatDateTime(e.acknowledgedAt)}</div>}</TD>
                      <TD className="text-xs text-muted">{NOTIF[e.notificationStatus]}</TD>
                      <TD className="text-right">
                        {e.status === 'ABIERTA' && has('alerts:acknowledge') && (
                          <Button size="sm" variant="secondary" onClick={() => void ack(e.id)}><Check /> Confirmar lectura</Button>
                        )}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </Card>
          )}
        </>
      )}

      {tab === 'rules' && (
        <>
          {rules.loading && <LoadingState />}
          {rules.error && <ErrorState error={rules.error} onRetry={rules.reload} />}
          {rules.data && rules.data.length === 0 && <EmptyState title="Sin reglas configuradas">No se establecen umbrales por defecto: deben definirse con validación técnica.</EmptyState>}
          {rules.data && rules.data.length > 0 && (
            <Card>
              <Table>
                <THead><tr><TH>Regla</TH><TH>Dispositivo</TH><TH>Variable</TH><TH>Condición</TH><TH>Persistencia</TH><TH>Severidad</TH><TH>Estado</TH><TH /></tr></THead>
                <TBody>
                  {rules.data.map((r) => (
                    <TR key={r.id}>
                      <TD className="font-medium">{r.name}</TD>
                      <TD className="font-mono text-xs">{devName(r.deviceId)}</TD>
                      <TD className="text-xs">{r.telemetryKey ?? 'Todas'}</TD>
                      <TD className="tabular text-xs">{COND[r.condition]} {r.threshold ?? ''}</TD>
                      <TD className="text-xs">{r.persistenceSamples} lectura(s)</TD>
                      <TD><SeverityBadge severity={r.severity} /></TD>
                      <TD><Badge variant={r.enabled ? 'ok' : 'muted'}>{r.enabled ? 'Habilitada' : 'Deshabilitada'}</Badge></TD>
                      <TD className="text-right">
                        {has('alerts:configure') && <Button size="sm" variant="ghost" onClick={() => setEditing(r)} aria-label="Editar regla"><Pencil /></Button>}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </Card>
          )}
        </>
      )}

      <SafetyDisclaimer />

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Nueva regla de alerta' : 'Editar regla'}>
        {editing !== null && devices.data && (
          <AlertRuleForm
            devices={devices.data.filter((d) => d.sensors.length > 0 || d.credentialId)}
            initial={editing === 'new' ? undefined : editing}
            onCancel={() => setEditing(null)}
            onSubmit={async (r) => {
              if (editing === 'new') await api.createAlertRule(r);
              else {
                const { deviceId: _d, telemetryKey: _k, ...patch } = r;
                void _d; void _k;
                await api.updateAlertRule(editing.id, patch);
              }
              setEditing(null);
              rules.reload();
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

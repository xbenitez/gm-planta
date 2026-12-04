/**
 * Registro/configuración de un dispositivo existente en ThingsBoard:
 * datos comerciales, vinculación por ID real, frecuencia, y selección
 * dinámica de variables (claves de telemetría descubiertas por el backend).
 */
import { Plus, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { DeviceWithSensors, Installation, Organization } from '@shared/types';
import type { DeviceInput, SensorInput } from '@/services/api/types';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Switch, Textarea } from '@/components/ui/input';

const emptySensor = (key = ''): SensorInput => ({ telemetryKey: key, name: key, variable: '', channel: '', description: '', unit: '', calibrationStatus: 'SIN_CALIBRAR', minDisplay: null, maxDisplay: null, visible: true });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function DeviceForm({ device, organizations, installations, onSubmit, onCancel }: {
  device?: DeviceWithSensors; organizations: Organization[]; installations: Installation[]; onSubmit: (d: DeviceInput) => Promise<void>; onCancel: () => void;
}) {
  const { api } = useAuth();
  const [f, setF] = useState<DeviceInput>(() =>
    device
      ? { organizationId: device.organizationId, installationId: device.installationId, name: device.name, description: device.description, hardware: device.hardware, thingsboardDeviceId: device.thingsboardDeviceId, expectedReportIntervalMinutes: device.expectedReportIntervalMinutes, staleFactor: device.staleFactor, sensors: device.sensors.map(({ id: _i, deviceId: _d, organizationId: _o, order: _r, ...s }) => s) }
      : { organizationId: organizations[0]?.id ?? '', installationId: '', name: '', description: '', hardware: '', thingsboardDeviceId: null, expectedReportIntervalMinutes: null, staleFactor: 2, sensors: [] },
  );
  const [discovered, setDiscovered] = useState<string[] | null>(null);
  const [discovering, setDiscovering] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof DeviceInput>(k: K, v: DeviceInput[K]) => setF((x) => ({ ...x, [k]: v }));
  const setSensor = (i: number, patch: Partial<SensorInput>) => setF((x) => ({ ...x, sensors: x.sensors.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));
  const orgInsts = installations.filter((i) => i.organizationId === f.organizationId);

  const discover = async () => {
    if (!f.thingsboardDeviceId || !UUID.test(f.thingsboardDeviceId)) return setErr('Ingrese un identificador de ThingsBoard válido (UUID) para consultar sus claves.');
    setDiscovering(true);
    setErr(null);
    try {
      setDiscovered(await api.discoverKeys(f.thingsboardDeviceId));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setDiscovering(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.installationId) return setErr('Seleccione la instalación.');
    if (f.thingsboardDeviceId && !UUID.test(f.thingsboardDeviceId)) return setErr('El identificador de ThingsBoard debe ser un UUID.');
    const keys = f.sensors.map((s) => s.telemetryKey.trim());
    if (keys.some((k) => !/^[\w.\-:]{1,100}$/.test(k))) return setErr('Hay variables con clave de telemetría vacía o inválida.');
    if (new Set(keys).size !== keys.length) return setErr('Hay claves de telemetría repetidas.');
    setBusy(true);
    setErr(null);
    try {
      await onSubmit({ ...f, thingsboardDeviceId: f.thingsboardDeviceId?.trim() || null });
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label htmlFor="d-name">Nombre comercial</Label><Input id="d-name" required value={f.name} onChange={(e) => set('name', e.target.value)} /></div>
        <div><Label htmlFor="d-hw">Hardware</Label><Input id="d-hw" value={f.hardware} onChange={(e) => set('hardware', e.target.value)} placeholder="ESP8266 · ADS1115 …" /></div>
        <div><Label htmlFor="d-org">Cliente</Label>
          <Select id="d-org" value={f.organizationId} disabled={!!device} onChange={(e) => setF((x) => ({ ...x, organizationId: e.target.value, installationId: '' }))}>
            {organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </Select>
        </div>
        <div><Label htmlFor="d-inst">Instalación</Label>
          <Select id="d-inst" value={f.installationId} onChange={(e) => set('installationId', e.target.value)}>
            <option value="">Seleccione…</option>
            {orgInsts.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </Select>
        </div>
      </div>
      <div><Label htmlFor="d-desc">Descripción</Label><Textarea id="d-desc" value={f.description} onChange={(e) => set('description', e.target.value)} /></div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-3">
          <Label htmlFor="d-tb">Identificador del dispositivo en ThingsBoard</Label>
          <div className="flex gap-2">
            <Input id="d-tb" className="font-mono text-xs" placeholder="PENDIENTE — UUID del dispositivo" value={f.thingsboardDeviceId ?? ''} onChange={(e) => set('thingsboardDeviceId', e.target.value || null)} />
            <Button variant="secondary" onClick={() => void discover()} disabled={discovering}><Search /> {discovering ? 'Consultando…' : 'Consultar claves'}</Button>
          </div>
          <p className="mt-1 text-xs text-muted">Déjelo vacío si aún no se conoce: el dispositivo quedará "pendiente de vinculación". No use identificadores ficticios.</p>
        </div>
        <div><Label htmlFor="d-int">Frecuencia esperada (min)</Label><Input id="d-int" type="number" min={1} placeholder="Sin verificar" value={f.expectedReportIntervalMinutes ?? ''} onChange={(e) => set('expectedReportIntervalMinutes', e.target.value ? Number(e.target.value) : null)} /></div>
        <div><Label htmlFor="d-sf">Factor de atraso</Label><Input id="d-sf" type="number" min={1} max={10} step="0.5" value={f.staleFactor} onChange={(e) => set('staleFactor', Number(e.target.value) || 2)} /></div>
      </div>

      {discovered && (
        <div className="rounded-lg border border-border p-3">
          <p className="mb-2 text-xs text-muted">Claves de telemetría disponibles en ThingsBoard ({discovered.length}). Seleccione las que desea mostrar:</p>
          <div className="flex flex-wrap gap-1.5">
            {discovered.map((k) => {
              const on = f.sensors.some((s) => s.telemetryKey === k);
              return (
                <button type="button" key={k} onClick={() => setF((x) => ({ ...x, sensors: on ? x.sensors.filter((s) => s.telemetryKey !== k) : [...x.sensors, emptySensor(k)] }))}
                  className={`cursor-pointer rounded-full border px-2.5 py-0.5 font-mono text-xs ${on ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted'}`}>{k}</button>
              );
            })}
            {discovered.length === 0 && <span className="text-xs text-muted">El dispositivo no tiene telemetría registrada todavía.</span>}
          </div>
        </div>
      )}

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-sm font-medium">Variables ({f.sensors.length})</h4>
          <Button size="sm" variant="ghost" onClick={() => set('sensors', [...f.sensors, emptySensor()])}><Plus /> Agregar manualmente</Button>
        </div>
        <div className="space-y-3">
          {f.sensors.map((s, i) => (
            <div key={i} className="rounded-lg border border-border p-3">
              <div className="grid gap-2 sm:grid-cols-4">
                <div><Label>Clave de telemetría</Label><Input className="font-mono text-xs" value={s.telemetryKey} onChange={(e) => setSensor(i, { telemetryKey: e.target.value })} /></div>
                <div><Label>Nombre del sensor</Label><Input value={s.name} onChange={(e) => setSensor(i, { name: e.target.value })} /></div>
                <div><Label>Variable / etiqueta</Label><Input value={s.variable} onChange={(e) => setSensor(i, { variable: e.target.value })} /></div>
                <div><Label>Canal</Label><Input value={s.channel} onChange={(e) => setSensor(i, { channel: e.target.value })} placeholder="AIN1, A0…" /></div>
                <div><Label>Unidad</Label><Input value={s.unit} onChange={(e) => setSensor(i, { unit: e.target.value })} placeholder="ADC, V, ppm…" /></div>
                <div><Label>Calibración</Label>
                  <Select value={s.calibrationStatus} onChange={(e) => setSensor(i, { calibrationStatus: e.target.value as SensorInput['calibrationStatus'] })}>
                    <option value="SIN_CALIBRAR">Sin calibrar</option><option value="CALIBRADO">Calibrado (documentado)</option><option value="NO_APLICA">No aplica</option>
                  </Select>
                </div>
                <div><Label>Mín. visualización</Label><Input type="number" step="any" value={s.minDisplay ?? ''} onChange={(e) => setSensor(i, { minDisplay: e.target.value === '' ? null : Number(e.target.value) })} /></div>
                <div><Label>Máx. visualización</Label><Input type="number" step="any" value={s.maxDisplay ?? ''} onChange={(e) => setSensor(i, { maxDisplay: e.target.value === '' ? null : Number(e.target.value) })} /></div>
              </div>
              <div className="mt-2 flex items-center gap-3">
                <Input placeholder="Descripción" value={s.description} onChange={(e) => setSensor(i, { description: e.target.value })} />
                <div className="flex shrink-0 items-center gap-2 text-xs text-muted">Visible <Switch checked={s.visible} onChange={(v) => setSensor(i, { visible: v })} label="Visible" /></div>
                <Button size="icon" variant="ghost" aria-label="Quitar variable" onClick={() => set('sensors', f.sensors.filter((_, j) => j !== i))}><Trash2 /></Button>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">Los valores en ppm solo deben declararse cuando exista una calibración válida. Las variables se configuran aquí sin modificar el código del frontend.</p>
      </div>

      {err && <p className="text-sm text-danger" role="alert">{err}</p>}
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onCancel}>Cancelar</Button><Button type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar dispositivo'}</Button></div>
    </form>
  );
}

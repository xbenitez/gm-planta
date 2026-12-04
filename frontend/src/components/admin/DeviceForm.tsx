/**
 * Alta y configuración de dispositivos (estilo ThingsBoard):
 * ID único (lo usa el firmware), datos generales, frecuencia esperada y variables
 * con su widget. Las variables pueden cargarse desde una plantilla del catálogo
 * o detectarse a partir de lo que el dispositivo ya envió.
 */
import { Plus, Radar, Trash2, Wand2 } from 'lucide-react';
import { useState } from 'react';
import type { DeviceWithSensors, Installation, Organization, SensorWidget } from '@shared/types';
import { DEVICE_CATALOG } from '@shared/catalog';
import { isValidDeviceId, suggestDeviceId, TELEMETRY_KEY_RE } from '@shared/ingest';
import type { DeviceInput, SensorInput } from '@/services/api/types';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Switch, Textarea } from '@/components/ui/input';

const emptySensor = (key = ''): SensorInput => ({
  telemetryKey: key, name: key, variable: '', channel: '', description: '', unit: '', calibrationStatus: 'SIN_CALIBRAR',
  minDisplay: null, maxDisplay: null, visible: true, widget: 'value',
});

const WIDGETS: Array<{ value: SensorWidget; label: string }> = [
  { value: 'gauge', label: 'Indicador (gauge)' },
  { value: 'value', label: 'Valor' },
  { value: 'chart', label: 'Gráfica' },
];

export function DeviceForm({ device, organizations, installations, onSubmit, onCancel }: {
  device?: DeviceWithSensors; organizations: Organization[]; installations: Installation[]; onSubmit: (d: DeviceInput) => Promise<void>; onCancel: () => void;
}) {
  const { api } = useAuth();
  const [f, setF] = useState<DeviceInput>(() =>
    device
      ? {
          id: device.id, organizationId: device.organizationId, installationId: device.installationId, name: device.name, description: device.description,
          hardware: device.hardware, expectedReportIntervalMinutes: device.expectedReportIntervalMinutes, staleFactor: device.staleFactor,
          sensors: device.sensors.map(({ id: _i, deviceId: _d, organizationId: _o, order: _r, ...s }) => ({ ...s, widget: s.widget ?? 'value' })),
        }
      : { id: '', organizationId: organizations[0]?.id ?? '', installationId: '', name: '', description: '', hardware: '', expectedReportIntervalMinutes: null, staleFactor: 2, sensors: [] },
  );
  const [idTouched, setIdTouched] = useState(!!device);
  const [detected, setDetected] = useState<string[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof DeviceInput>(k: K, v: DeviceInput[K]) => setF((x) => ({ ...x, [k]: v }));
  const setSensor = (i: number, patch: Partial<SensorInput>) => setF((x) => ({ ...x, sensors: x.sensors.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));
  const orgInsts = installations.filter((i) => i.organizationId === f.organizationId);

  const applyTemplate = (id: string) => {
    const t = DEVICE_CATALOG.find((d) => d.id === id);
    if (!t) return;
    setF((x) => ({
      ...x,
      name: x.name || t.name,
      id: device ? x.id : x.id || t.id,
      description: x.description || t.description,
      hardware: x.hardware || t.hardware,
      expectedReportIntervalMinutes: x.expectedReportIntervalMinutes ?? t.expectedReportIntervalMinutes,
      sensors: t.sensors.map((s) => ({ ...s })),
    }));
  };

  const detect = async () => {
    if (!device) return;
    setErr(null);
    try {
      const r = await api.getDeviceKeys(device.id);
      setDetected(r.discovered ?? []);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!device && !isValidDeviceId(f.id)) return setErr('El ID debe tener de 3 a 40 caracteres: minúsculas, números y guiones (ej. monitor-4).');
    if (!f.installationId) return setErr('Seleccione la instalación.');
    const keys = f.sensors.map((s) => s.telemetryKey.trim());
    if (keys.some((k) => !TELEMETRY_KEY_RE.test(k))) return setErr('Hay variables con clave vacía o inválida (letras, números y _; debe empezar con letra).');
    if (new Set(keys).size !== keys.length) return setErr('Hay claves de telemetría repetidas.');
    setBusy(true);
    setErr(null);
    try {
      await onSubmit({ ...f, sensors: f.sensors.map((s) => ({ ...s, telemetryKey: s.telemetryKey.trim() })) });
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {!device && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface-2/40 p-3 text-xs">
          <Wand2 className="size-4 text-primary" />
          <span className="text-muted">Cargar plantilla del firmware:</span>
          {DEVICE_CATALOG.map((t) => (
            <Button key={t.id} size="sm" variant="secondary" onClick={() => applyTemplate(t.id)}>{t.name}</Button>
          ))}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label htmlFor="d-name">Nombre</Label>
          <Input id="d-name" required value={f.name} onChange={(e) => setF((x) => ({ ...x, name: e.target.value, id: idTouched ? x.id : suggestDeviceId(e.target.value) }))} />
        </div>
        <div><Label htmlFor="d-id">ID del dispositivo</Label>
          <Input id="d-id" className="font-mono" required disabled={!!device} value={f.id} placeholder="monitor-4"
            onChange={(e) => { setIdTouched(true); set('id', e.target.value.toLowerCase()); }} />
          <p className="mt-1 text-[11px] text-muted">{device ? 'El ID no se puede cambiar.' : 'Único. Se escribe en el firmware (DEVICE_ID). Minúsculas, números y guiones.'}</p>
        </div>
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
        <div className="sm:col-span-2"><Label htmlFor="d-hw">Hardware</Label><Input id="d-hw" value={f.hardware} onChange={(e) => set('hardware', e.target.value)} placeholder="ESP8266 · ADS1115 …" /></div>
      </div>
      <div><Label htmlFor="d-desc">Descripción</Label><Textarea id="d-desc" value={f.description} onChange={(e) => set('description', e.target.value)} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label htmlFor="d-int">Frecuencia esperada (min)</Label><Input id="d-int" type="number" min={1} placeholder="Sin verificar" value={f.expectedReportIntervalMinutes ?? ''} onChange={(e) => set('expectedReportIntervalMinutes', e.target.value ? Number(e.target.value) : null)} /></div>
        <div><Label htmlFor="d-sf">Factor de atraso</Label><Input id="d-sf" type="number" min={1} max={10} step="0.5" value={f.staleFactor} onChange={(e) => set('staleFactor', Number(e.target.value) || 2)} />
          <p className="mt-1 text-[11px] text-muted">Se considera desconectado si no envía datos en frecuencia × factor.</p>
        </div>
      </div>

      {detected && (
        <div className="rounded-lg border border-border p-3">
          <p className="mb-2 text-xs text-muted">Claves recibidas del dispositivo ({detected.length}). Toque para agregar o quitar:</p>
          <div className="flex flex-wrap gap-1.5">
            {detected.map((k) => {
              const on = f.sensors.some((s) => s.telemetryKey === k);
              return (
                <button type="button" key={k} onClick={() => setF((x) => ({ ...x, sensors: on ? x.sensors.filter((s) => s.telemetryKey !== k) : [...x.sensors, emptySensor(k)] }))}
                  className={`cursor-pointer rounded-full border px-2.5 py-0.5 font-mono text-xs ${on ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted'}`}>{k}</button>
              );
            })}
            {detected.length === 0 && <span className="text-xs text-muted">El dispositivo todavía no ha enviado datos.</span>}
          </div>
        </div>
      )}

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-medium">Variables y widgets ({f.sensors.length})</h4>
          <div className="flex gap-1">
            {device && <Button size="sm" variant="ghost" onClick={() => void detect()}><Radar /> Detectar variables recibidas</Button>}
            <Button size="sm" variant="ghost" onClick={() => set('sensors', [...f.sensors, emptySensor()])}><Plus /> Agregar</Button>
          </div>
        </div>
        <div className="space-y-3">
          {f.sensors.map((s, i) => (
            <div key={i} className="rounded-lg border border-border p-3">
              <div className="grid gap-2 sm:grid-cols-4">
                <div><Label>Clave (firmware)</Label><Input className="font-mono text-xs" value={s.telemetryKey} onChange={(e) => setSensor(i, { telemetryKey: e.target.value })} /></div>
                <div><Label>Nombre</Label><Input value={s.name} onChange={(e) => setSensor(i, { name: e.target.value })} /></div>
                <div><Label>Variable / etiqueta</Label><Input value={s.variable} onChange={(e) => setSensor(i, { variable: e.target.value })} /></div>
                <div><Label>Canal</Label><Input value={s.channel} onChange={(e) => setSensor(i, { channel: e.target.value })} placeholder="AIN1, A0…" /></div>
                <div><Label>Unidad</Label><Input value={s.unit} onChange={(e) => setSensor(i, { unit: e.target.value })} placeholder="ADC, V, mV…" /></div>
                <div><Label>Calibración</Label>
                  <Select value={s.calibrationStatus} onChange={(e) => setSensor(i, { calibrationStatus: e.target.value as SensorInput['calibrationStatus'] })}>
                    <option value="SIN_CALIBRAR">Sin calibrar</option><option value="CALIBRADO">Calibrado (documentado)</option><option value="NO_APLICA">No aplica</option>
                  </Select>
                </div>
                <div><Label>Mín. / máx. del widget</Label>
                  <div className="flex gap-1">
                    <Input type="number" step="any" aria-label="Mínimo" value={s.minDisplay ?? ''} onChange={(e) => setSensor(i, { minDisplay: e.target.value === '' ? null : Number(e.target.value) })} />
                    <Input type="number" step="any" aria-label="Máximo" value={s.maxDisplay ?? ''} onChange={(e) => setSensor(i, { maxDisplay: e.target.value === '' ? null : Number(e.target.value) })} />
                  </div>
                </div>
                <div><Label>Widget</Label>
                  <Select value={s.widget} onChange={(e) => setSensor(i, { widget: e.target.value as SensorWidget })}>
                    {WIDGETS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
                  </Select>
                </div>
              </div>
              <div className="mt-2 flex items-center gap-3">
                <Input placeholder="Descripción" value={s.description} onChange={(e) => setSensor(i, { description: e.target.value })} />
                <div className="flex shrink-0 items-center gap-2 text-xs text-muted">Visible <Switch checked={s.visible} onChange={(v) => setSensor(i, { visible: v })} label="Visible" /></div>
                <Button size="icon" variant="ghost" aria-label="Quitar variable" onClick={() => set('sensors', f.sensors.filter((_, j) => j !== i))}><Trash2 /></Button>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">Declare ppm solo cuando exista una calibración documentada. La clave debe coincidir exactamente con la que envía el firmware.</p>
      </div>

      {err && <p className="text-sm text-danger" role="alert">{err}</p>}
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onCancel}>Cancelar</Button><Button type="submit" disabled={busy}>{busy ? 'Guardando…' : device ? 'Guardar cambios' : 'Registrar dispositivo'}</Button></div>
    </form>
  );
}

import { useState } from 'react';
import type { AlertRule, DeviceWithSensors } from '@shared/types';
import type { AlertRuleInput } from '@/services/api/types';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Switch } from '@/components/ui/input';

const CONDITIONS: Array<{ v: AlertRule['condition']; label: string }> = [
  { v: 'GT', label: 'Mayor que (>)' },
  { v: 'GTE', label: 'Mayor o igual (≥)' },
  { v: 'LT', label: 'Menor que (<)' },
  { v: 'LTE', label: 'Menor o igual (≤)' },
  { v: 'NO_DATA', label: 'Ausencia de datos' },
];

export function AlertRuleForm({ devices, initial, onSubmit, onCancel }: { devices: DeviceWithSensors[]; initial?: AlertRule; onSubmit: (r: AlertRuleInput) => Promise<void>; onCancel: () => void }) {
  const [f, setF] = useState<AlertRuleInput>(
    initial ?? { deviceId: devices[0]?.id ?? '', telemetryKey: devices[0]?.sensors[0]?.telemetryKey ?? null, name: '', condition: 'GT', threshold: null, severity: 'ADVERTENCIA', persistenceSamples: 1, notifyEmail: false, enabled: true },
  );
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const device = devices.find((d) => d.id === f.deviceId);
  const sensor = device?.sensors.find((s) => s.telemetryKey === f.telemetryKey);
  const set = <K extends keyof AlertRuleInput>(k: K, v: AlertRuleInput[K]) => setF((x) => ({ ...x, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.name.trim()) return setErr('Indique un nombre para la regla.');
    if (f.condition !== 'NO_DATA' && (f.threshold === null || !f.telemetryKey)) return setErr('Las reglas por umbral requieren variable y umbral.');
    setBusy(true);
    setErr(null);
    try {
      await onSubmit(f);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div>
        <Label htmlFor="r-name">Nombre</Label>
        <Input id="r-name" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Ej.: Lectura elevada MQ-7" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="r-dev">Dispositivo</Label>
          <Select id="r-dev" value={f.deviceId} disabled={!!initial} onChange={(e) => {
            const d = devices.find((x) => x.id === e.target.value);
            setF((x) => ({ ...x, deviceId: e.target.value, telemetryKey: d?.sensors[0]?.telemetryKey ?? null }));
          }}>
            {devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
        </div>
        <div>
          <Label htmlFor="r-cond">Condición</Label>
          <Select id="r-cond" value={f.condition} onChange={(e) => set('condition', e.target.value as AlertRule['condition'])}>
            {CONDITIONS.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="r-key">Variable</Label>
          <Select id="r-key" value={f.telemetryKey ?? ''} disabled={!!initial} onChange={(e) => set('telemetryKey', e.target.value || null)}>
            {f.condition === 'NO_DATA' && <option value="">Cualquier variable del dispositivo</option>}
            {device?.sensors.map((s) => <option key={s.telemetryKey} value={s.telemetryKey}>{s.name} ({s.unit || 'sin unidad'})</option>)}
          </Select>
        </div>
        <div>
          <Label htmlFor="r-thr">{f.condition === 'NO_DATA' ? 'Minutos sin datos (vacío = intervalo × factor)' : `Umbral ${sensor?.unit ? `(${sensor.unit})` : ''}`}</Label>
          <Input id="r-thr" type="number" step="any" value={f.threshold ?? ''} onChange={(e) => set('threshold', e.target.value === '' ? null : Number(e.target.value))} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="r-sev">Severidad</Label>
          <Select id="r-sev" value={f.severity} onChange={(e) => set('severity', e.target.value as AlertRule['severity'])}>
            <option value="INFO">Informativa</option>
            <option value="ADVERTENCIA">Advertencia</option>
            <option value="CRITICA">Crítica</option>
          </Select>
        </div>
        <div>
          <Label htmlFor="r-pers">Persistencia (lecturas consecutivas)</Label>
          <Input id="r-pers" type="number" min={1} max={20} value={f.persistenceSamples} onChange={(e) => set('persistenceSamples', Math.max(1, Number(e.target.value) || 1))} />
        </div>
      </div>
      <div className="flex items-center justify-between rounded-lg border border-border p-3">
        <div>
          <div className="text-sm">Notificación por correo</div>
          <div className="text-xs text-muted">Requiere proveedor de correo configurado. Sin proveedor, el evento queda "pendiente de proveedor" (no se simula el envío).</div>
        </div>
        <Switch checked={f.notifyEmail} onChange={(v) => set('notifyEmail', v)} label="Notificación por correo" />
      </div>
      <div className="flex items-center justify-between rounded-lg border border-border p-3">
        <span className="text-sm">Regla habilitada</span>
        <Switch checked={f.enabled} onChange={(v) => set('enabled', v)} label="Regla habilitada" />
      </div>
      {sensor && sensor.calibrationStatus !== 'CALIBRADO' && f.condition !== 'NO_DATA' && (
        <p className="rounded-lg border border-warn/30 bg-warn/10 p-2 text-xs text-warn">
          Esta variable no tiene calibración documentada: el umbral se aplica sobre el valor bruto ({sensor.unit || 'sin unidad'}) y las alertas se marcarán como "lectura sin calibración". No establezca límites de seguridad sin validación técnica.
        </p>
      )}
      {err && <p className="text-sm text-danger">{err}</p>}
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="ghost" onClick={onCancel}>Cancelar</Button>
        <Button type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar regla'}</Button>
      </div>
    </form>
  );
}

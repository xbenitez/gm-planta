/** Atributos que reporta el propio dispositivo (firmware, Wi-Fi, diagnósticos), estilo "client attributes". */
import type { Device } from '@shared/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const LABELS: Record<string, string> = {
  fw: 'Firmware',
  rssi: 'Señal Wi-Fi (dBm)',
  ip: 'Dirección IP',
  uptime_s: 'Tiempo encendido',
  heap: 'Memoria libre',
  chip: 'Chip ID',
  ads0_ok: 'ADS1115 0x48',
  ads1_ok: 'ADS1115 0x49',
  ads_ok: 'ADS1115',
  adc_saturado: 'ADC saturado',
  pending: 'Lecturas en cola',
};

function duration(s: number): string {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}

export function show(k: string, v: string | number | boolean): string {
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (k === 'uptime_s' && typeof v === 'number') return duration(v);
  if (k === 'heap' && typeof v === 'number') return `${(v / 1024).toFixed(1)} KB`;
  return String(v);
}

export function AttributesCard({ device }: { device: Device }) {
  const entries = Object.entries(device.attributes ?? {}).sort(([a], [b]) => a.localeCompare(b));
  return (
    <Card>
      <CardHeader><CardTitle>Atributos del dispositivo</CardTitle></CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <p className="text-sm text-muted">El dispositivo aún no ha reportado atributos.</p>
        ) : (
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {entries.map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-muted">{LABELS[k] ?? k}</dt>
                <dd className={`mt-0.5 font-mono text-sm ${k === 'adc_saturado' && v === true ? 'text-warn' : ''}`}>{show(k, v)}</dd>
              </div>
            ))}
          </dl>
        )}
      </CardContent>
    </Card>
  );
}

/** Atributos que reporta el propio dispositivo (firmware, Wi-Fi, diagnósticos), estilo "client attributes". */
import type { Device } from '@shared/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const LABELS: Record<string, string> = {
  fw: 'Firmware',
  rssi: 'Señal Wi-Fi (dBm)',
  ip: 'Dirección IP',
  uptime_s: 'Encendido (s)',
  heap: 'Memoria libre (bytes)',
  chip: 'Chip ID',
  ads0_ok: 'ADS1115 0x48',
  ads1_ok: 'ADS1115 0x49',
  ads_ok: 'ADS1115',
  adc_saturado: 'ADC saturado',
  pending: 'Lecturas en cola',
};

const show = (v: string | number | boolean) => (typeof v === 'boolean' ? (v ? 'Sí' : 'No') : String(v));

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
                <dd className={`mt-0.5 font-mono text-sm ${k === 'adc_saturado' && v === true ? 'text-warn' : ''}`}>{show(v)}</dd>
              </div>
            ))}
          </dl>
        )}
      </CardContent>
    </Card>
  );
}

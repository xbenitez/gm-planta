import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { localInputToUtc, utcToLocalInput } from '@/utils/format';

export type RangePreset = '24h' | '7d' | '30d' | 'custom';
export interface TimeRange {
  preset: RangePreset;
  startTs: number;
  endTs: number;
}

const PRESETS: Array<{ v: Exclude<RangePreset, 'custom'>; label: string; ms: number }> = [
  { v: '24h', label: 'Últimas 24 h', ms: 86_400_000 },
  { v: '7d', label: 'Últimos 7 días', ms: 7 * 86_400_000 },
  { v: '30d', label: 'Últimos 30 días', ms: 30 * 86_400_000 },
];

export function presetRange(p: Exclude<RangePreset, 'custom'>, now = Date.now()): TimeRange {
  const ms = PRESETS.find((x) => x.v === p)!.ms;
  return { preset: p, startTs: now - ms, endTs: now };
}

export function TimeRangePicker({ value, onChange }: { value: TimeRange; onChange: (r: TimeRange) => void }) {
  const [from, setFrom] = useState(utcToLocalInput(value.startTs));
  const [to, setTo] = useState(utcToLocalInput(value.endTs));
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Período">
        {PRESETS.map((p) => (
          <Button key={p.v} size="sm" variant={value.preset === p.v ? 'default' : 'secondary'} onClick={() => onChange(presetRange(p.v))} aria-pressed={value.preset === p.v}>
            {p.label}
          </Button>
        ))}
        <Button size="sm" variant={value.preset === 'custom' ? 'default' : 'secondary'} onClick={() => onChange({ ...value, preset: 'custom' })} aria-pressed={value.preset === 'custom'}>
          Rango personalizado
        </Button>
      </div>
      {value.preset === 'custom' && (
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <Label htmlFor="range-from">Desde (hora de Ecuador)</Label>
            <Input id="range-from" type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} className="w-52" />
          </div>
          <div>
            <Label htmlFor="range-to">Hasta</Label>
            <Input id="range-to" type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} className="w-52" />
          </div>
          <Button
            size="sm"
            onClick={() => {
              const s = localInputToUtc(from);
              const e = localInputToUtc(to);
              if (!s || !e || e <= s) return setErr('El rango no es válido: la fecha final debe ser posterior a la inicial.');
              if (e - s > 93 * 86_400_000) return setErr('El rango máximo es de 93 días.');
              setErr(null);
              onChange({ preset: 'custom', startTs: s, endTs: e });
            }}
          >
            Aplicar
          </Button>
          {err && <p className="w-full text-xs text-danger">{err}</p>}
        </div>
      )}
    </div>
  );
}

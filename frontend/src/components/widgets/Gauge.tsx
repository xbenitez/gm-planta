/** Indicador semicircular (gauge) para el último valor de una variable. */
import { formatValue } from '@/utils/format';

export function Gauge({ value, min, max, unit, decimals = 2 }: { value: number | null; min: number | null; max: number | null; unit: string; decimals?: number }) {
  const lo = min ?? 0;
  const hi = max ?? Math.max(lo + 1, (value ?? 0) * 1.5 || 1);
  const ratio = value === null ? 0 : Math.min(1, Math.max(0, (value - lo) / (hi - lo)));
  const r = 52;
  const cx = 64;
  const cy = 64;
  const arc = (t: number) => {
    const a = Math.PI * (1 - t);
    return [cx + r * Math.cos(a), cy - r * Math.sin(a)] as const;
  };
  const [x0, y0] = arc(0);
  const [x1, y1] = arc(1);
  const [xv, yv] = arc(ratio);
  const outOfRange = value !== null && (value < lo || value > hi);
  return (
    <div className="flex flex-col items-center" role="img" aria-label={`Valor ${value === null ? 'sin datos' : formatValue(value, decimals)} ${unit}, escala ${lo} a ${hi}`}>
      <svg viewBox="0 0 128 76" className="w-full max-w-[220px]">
        <path d={`M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`} fill="none" stroke="var(--gm-surface-2)" strokeWidth="10" strokeLinecap="round" />
        {value !== null && ratio > 0 && (
          <path d={`M ${x0} ${y0} A ${r} ${r} 0 0 1 ${xv} ${yv}`} fill="none" stroke={outOfRange ? 'var(--gm-warn)' : 'var(--gm-primary)'} strokeWidth="10" strokeLinecap="round" />
        )}
        {value !== null && <circle cx={xv} cy={yv} r="4.5" fill="var(--gm-text)" />}
        <text x="64" y="58" textAnchor="middle" className="tabular" fill="var(--gm-text)" fontSize="17" fontWeight="600">
          {value === null ? '—' : formatValue(value, decimals)}
        </text>
        <text x="64" y="72" textAnchor="middle" fill="var(--gm-muted)" fontSize="9">{unit}</text>
      </svg>
      <div className="flex w-full max-w-[220px] justify-between px-1 text-[10px] text-muted tabular">
        <span>{formatValue(lo, decimals)}</span>
        <span>{formatValue(hi, decimals)}</span>
      </div>
    </div>
  );
}

import { Line, LineChart, ResponsiveContainer, YAxis } from 'recharts';
import type { TelemetryPoint } from '@shared/types';

export function Sparkline({ points, color = 'var(--gm-primary)', height = 44 }: { points: TelemetryPoint[]; color?: string; height?: number }) {
  if (points.filter((p) => p.value !== null).length < 2) {
    return <div style={{ height }} className="flex items-center text-xs text-muted">Histórico insuficiente</div>;
  }
  return (
    <div style={{ height }} aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 4, right: 2, bottom: 4, left: 2 }}>
          <YAxis hide domain={['dataMin', 'dataMax']} />
          <Line type="monotone" dataKey="value" stroke={color} strokeWidth={1.75} dot={false} isAnimationActive={false} connectNulls={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

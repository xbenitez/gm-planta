import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { cn } from '@/utils/cn';

export function KpiCard({ icon, label, value, hint, tone = 'primary' }: { icon: ReactNode; label: string; value: ReactNode; hint?: ReactNode; tone?: 'primary' | 'ok' | 'warn' | 'danger' }) {
  const toneCls = { primary: 'bg-primary/10 text-primary', ok: 'bg-ok/10 text-ok', warn: 'bg-warn/10 text-warn', danger: 'bg-danger/10 text-danger' }[tone];
  return (
    <Card className="gm-fade-in min-w-0 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
          <p className="tabular mt-2 text-2xl font-semibold break-words sm:text-3xl">{value}</p>
          {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
        </div>
        <div className={cn('hidden shrink-0 rounded-lg p-2.5 sm:block', toneCls)}>{icon}</div>
      </div>
    </Card>
  );
}

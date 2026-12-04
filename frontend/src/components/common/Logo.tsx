import { brand } from '@/config/brand';

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      {brand.logoUrl ? (
        <img src={brand.logoUrl} alt={brand.productName} className="size-8 rounded-lg" />
      ) : (
        <svg viewBox="0 0 64 64" className="size-8 shrink-0" aria-hidden>
          <rect width="64" height="64" rx="14" fill="var(--gm-surface-2)" />
          <path d="M14 44V28l10-8v8l10-8v8l10-8v24z" fill="none" stroke="var(--gm-primary)" strokeWidth="4" strokeLinejoin="round" />
          <circle cx="48" cy="18" r="5" fill="var(--gm-ok)" />
        </svg>
      )}
      {!compact && (
        <div className="leading-tight">
          <div className="font-mono text-sm font-bold tracking-wider text-text">{brand.productName}</div>
          <div className="text-[10px] uppercase tracking-widest text-muted">Monitoreo industrial</div>
        </div>
      )}
    </div>
  );
}

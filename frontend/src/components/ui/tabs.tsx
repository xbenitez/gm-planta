import { cn } from '@/utils/cn';

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: Array<{ value: T; label: string; hidden?: boolean }> }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto rounded-lg border border-border bg-surface p-1">
      {items
        .filter((i) => !i.hidden)
        .map((i) => (
          <button
            key={i.value}
            role="tab"
            aria-selected={value === i.value}
            onClick={() => onChange(i.value)}
            className={cn(
              'cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors',
              value === i.value ? 'bg-primary/15 text-primary' : 'text-muted hover:text-text',
            )}
          >
            {i.label}
          </button>
        ))}
    </div>
  );
}

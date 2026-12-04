import { FlaskConical } from 'lucide-react';

/** Indicador permanente del modo demostración. */
export function DemoBanner() {
  return (
    <div role="note" className="sticky top-0 z-40 flex items-center justify-center gap-2 bg-warn px-3 py-1.5 text-center text-xs font-bold tracking-wide text-black sm:text-sm">
      <FlaskConical className="size-4 shrink-0" aria-hidden />
      MODO DEMOSTRACIÓN — DATOS SIMULADOS
    </div>
  );
}

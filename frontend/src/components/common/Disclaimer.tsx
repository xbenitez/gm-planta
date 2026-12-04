import { ShieldAlert } from 'lucide-react';

/** Aviso de seguridad: la plataforma no sustituye equipos certificados. */
export function SafetyDisclaimer() {
  return (
    <p className="flex items-start gap-2 text-xs text-muted">
      <ShieldAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      GM_PLANTA no sustituye sistemas certificados de detección de gases ni dispositivos de seguridad industrial. Las lecturas sin calibración no
      representan concentraciones físicas validadas.
    </p>
  );
}

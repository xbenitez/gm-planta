/**
 * Muestra UNA sola vez el token generado para un dispositivo y el bloque listo
 * para pegar en secrets.h del firmware. El token no se guarda en la plataforma.
 */
import { Check, Copy, KeyRound, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import type { DeviceCredential } from '@/services/api/types';
import { Button } from '@/components/ui/button';

export function secretsHeader(c: DeviceCredential): string {
  return [
    '// GM_PLANTA — credenciales del dispositivo. NO subir este archivo a GitHub.',
    `#define FIREBASE_API_KEY    "${c.firebaseApiKey}"`,
    `#define FIREBASE_PROJECT_ID "${c.firebaseProjectId}"`,
    `#define DEVICE_ID           "${c.deviceId}"`,
    `#define DEVICE_TOKEN        "${c.token}"`,
  ].join('\n');
}

export function DeviceCredentialView({ credential, onClose }: { credential: DeviceCredential; onClose: () => void }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  };
  const block = secretsHeader(credential);
  return (
    <div className="space-y-4 text-sm">
      <div className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/10 p-3 text-xs">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" />
        <p>Copie el token ahora: <strong>no se volverá a mostrar</strong>. Si lo pierde, genere uno nuevo (el anterior deja de funcionar). No lo comparta ni lo suba a GitHub.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-[auto_1fr_auto] sm:items-center">
        <span className="text-xs text-muted">ID del dispositivo</span>
        <code className="rounded bg-surface-2 px-2 py-1 font-mono text-xs break-all">{credential.deviceId}</code>
        <Button size="sm" variant="ghost" onClick={() => void copy('id', credential.deviceId)}>{copied === 'id' ? <Check /> : <Copy />}</Button>
        <span className="text-xs text-muted">Token</span>
        <code className="rounded bg-surface-2 px-2 py-1 font-mono text-xs break-all" data-testid="device-token">{credential.token}</code>
        <Button size="sm" variant="ghost" onClick={() => void copy('token', credential.token)}>{copied === 'token' ? <Check /> : <Copy />}</Button>
      </div>
      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs text-muted"><KeyRound className="size-3.5" /> Pegue esto en <code>secrets.h</code> (junto a su Wi-Fi)</span>
          <Button size="sm" variant="secondary" onClick={() => void copy('block', block)}>{copied === 'block' ? <><Check /> Copiado</> : <><Copy /> Copiar bloque</>}</Button>
        </div>
        <pre className="overflow-x-auto rounded-lg border border-border bg-bg p-3 font-mono text-[11px] leading-relaxed">{block}</pre>
      </div>
      <div className="flex justify-end"><Button onClick={onClose}>Listo, ya lo copié</Button></div>
    </div>
  );
}

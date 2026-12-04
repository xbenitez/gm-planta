import { ROLE_DEFINITIONS, PERMISSION_LABELS, type Permission } from '@shared/roles';
import { useAuth } from '@/contexts/AuthContext';
import { PageHeader } from '@/components/common/PageHeader';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { APP_MODE, APP_TIMEZONE, REFRESH_INTERVAL_MS } from '@/config/app';
import { brand } from '@/config/brand';
import { useState } from 'react';

export function SettingsPage() {
  const { me, primaryRole, resetPassword, mode } = useAuth();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="space-y-6">
      <PageHeader title="Configuración" description="Preferencias de usuario y opciones de la plataforma." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Mi cuenta</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div><span className="text-muted">Nombre: </span>{me?.displayName}</div>
            <div><span className="text-muted">Correo: </span>{me?.email}</div>
            <div className="flex flex-wrap items-center gap-2"><span className="text-muted">Nivel: </span>{primaryRole && <Badge>{ROLE_DEFINITIONS[primaryRole].label}</Badge>}</div>
            {me?.memberships.map((m) => (
              <div key={m.organizationId} className="text-xs text-muted">
                {m.organizationName}: {ROLE_DEFINITIONS[m.role].label} · {m.installationIds ? `${m.installationIds.length} instalación(es)` : 'todas las instalaciones'}
              </div>
            ))}
            {mode === 'live' && me?.email && (
              <Button variant="secondary" size="sm" onClick={async () => {
                try { await resetPassword(me.email); setMsg('Se envió un correo para cambiar la contraseña.'); } catch (e) { setMsg((e as Error).message); }
              }}>Cambiar contraseña</Button>
            )}
            {msg && <p className="text-xs text-muted">{msg}</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Plataforma</CardTitle><CardDescription>{brand.concept}</CardDescription></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div><span className="text-muted">Modo: </span>{APP_MODE === 'demo' ? 'DEMOSTRACIÓN (datos simulados)' : 'LIVE (dispositivos → Firebase)'}</div>
            <div><span className="text-muted">Zona horaria: </span>{APP_TIMEZONE} (los datos se almacenan en UTC)</div>
            <div><span className="text-muted">Refresco del portal: </span>{REFRESH_INTERVAL_MS / 1000} s — no es la frecuencia de muestreo de los sensores.</div>
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader><CardTitle>Mis permisos</CardTitle><CardDescription>Según su nivel de acceso. Las reglas de seguridad de la base de datos aplican estos mismos permisos.</CardDescription></CardHeader>
        <CardContent className="flex flex-wrap gap-1.5">
          {(me?.permissions ?? []).map((p) => <Badge key={p} variant="muted">{PERMISSION_LABELS[p as Permission] ?? p}</Badge>)}
        </CardContent>
      </Card>
    </div>
  );
}

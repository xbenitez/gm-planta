import { Eye, FlaskConical, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { ROLE_DEFINITIONS, ROLES, type Role } from '@shared/roles';
import { useAuth } from '@/contexts/AuthContext';
import { brand } from '@/config/brand';
import { firebaseConfigured } from '@/config/app';
import { Logo } from '@/components/common/Logo';
import { DemoBanner } from '@/components/common/DemoBanner';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { Card } from '@/components/ui/card';

export function LoginPage() {
  const { mode, login, loginDemo, resetPassword, error: sessionError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const [showPw, setShowPw] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setInfo(null);
    setBusy(true);
    try {
      if (forgot) {
        await resetPassword(email.trim());
        setInfo('Si el correo está registrado, recibirá un enlace para restablecer la contraseña.');
      } else {
        await login(email.trim(), password);
      }
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-full">
      {mode === 'demo' && <DemoBanner />}
      <div className="grid min-h-[calc(100vh-2rem)] lg:grid-cols-2">
        <div className="relative hidden overflow-hidden border-r border-border bg-surface lg:flex lg:flex-col lg:justify-between lg:p-12">
          <div className="pointer-events-none absolute inset-0 opacity-30 [background-image:linear-gradient(var(--gm-border)_1px,transparent_1px),linear-gradient(90deg,var(--gm-border)_1px,transparent_1px)] [background-size:40px_40px]" />
          <div className="relative"><Logo /></div>
          <div className="relative max-w-md">
            <h1 className="font-mono text-4xl font-bold tracking-wider">{brand.productName}</h1>
            <p className="mt-3 text-lg text-primary">{brand.tagline}</p>
            <p className="mt-6 text-sm leading-relaxed text-muted">
              Supervisión remota de variables ambientales y operativas de sus plantas industriales: mediciones, históricos, alertas y reportes en un solo portal privado.
            </p>
          </div>
          <p className="relative flex items-center gap-2 text-xs text-muted"><ShieldCheck className="size-4 text-ok" /> Acceso cifrado · permisos por nivel · credenciales de integración protegidas en el servidor</p>
        </div>

        <div className="flex items-center justify-center p-6">
          <div className="w-full max-w-sm">
            <div className="mb-8 lg:hidden"><Logo /></div>
            {mode === 'live' ? (
              <>
                <h2 className="text-2xl font-semibold">{forgot ? 'Recuperar contraseña' : 'Iniciar sesión'}</h2>
                <p className="mt-1 text-sm text-muted">{forgot ? 'Le enviaremos un enlace a su correo.' : 'Acceso corporativo a GM_PLANTA.'}</p>
                {!firebaseConfigured && <p className="mt-4 rounded-lg border border-warn/30 bg-warn/10 p-3 text-xs text-warn">Firebase no está configurado. Complete frontend/.env (ver .env.example) o use el modo demostración.</p>}
                {sessionError && <p className="mt-4 rounded-lg border border-danger/30 bg-danger/10 p-3 text-xs text-danger">{sessionError}</p>}
                <form onSubmit={submit} className="mt-6 space-y-4">
                  <div>
                    <Label htmlFor="email">Correo electrónico</Label>
                    <Input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
                  </div>
                  {!forgot && (
                    <div>
                      <Label htmlFor="password">Contraseña</Label>
                      <div className="relative">
                        <Input id="password" type={showPw ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="pr-10" />
                        <button type="button" onClick={() => setShowPw((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-text" aria-label={showPw ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                          <Eye className="size-4" />
                        </button>
                      </div>
                    </div>
                  )}
                  {err && <p className="text-sm text-danger" role="alert">{err}</p>}
                  {info && <p className="text-sm text-ok" role="status">{info}</p>}
                  <Button type="submit" className="w-full" size="lg" disabled={busy || !firebaseConfigured}>
                    {busy ? <Loader2 className="animate-spin" /> : <KeyRound />} {forgot ? 'Enviar enlace' : 'Ingresar'}
                  </Button>
                  <button type="button" className="w-full text-center text-sm text-primary hover:underline" onClick={() => { setForgot((f) => !f); setErr(null); setInfo(null); }}>
                    {forgot ? 'Volver al inicio de sesión' : '¿Olvidó su contraseña?'}
                  </button>
                </form>
              </>
            ) : (
              <>
                <h2 className="flex items-center gap-2 text-2xl font-semibold"><FlaskConical className="size-6 text-warn" /> Modo demostración</h2>
                <p className="mt-1 text-sm text-muted">Explore la plataforma con datos simulados. Elija un nivel de acceso para ver qué módulos y acciones habilita cada uno.</p>
                <div className="mt-6 space-y-2">
                  {ROLES.map((r: Role) => (
                    <Card key={r} className="cursor-pointer p-4 transition-colors hover:border-primary" onClick={() => void loginDemo(r)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && void loginDemo(r)}>
                      <div className="font-medium">{ROLE_DEFINITIONS[r].label}</div>
                      <div className="mt-0.5 text-xs text-muted">{ROLE_DEFINITIONS[r].description}</div>
                    </Card>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

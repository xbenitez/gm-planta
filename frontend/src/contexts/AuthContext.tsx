/**
 * Sesión y permisos del usuario.
 * - LIVE: Firebase Authentication (correo/contraseña) + /api/me (permisos calculados en el servidor).
 * - DEMO: selección de un nivel de demostración (sin credenciales).
 * Los permisos aquí solo controlan la interfaz; el backend vuelve a validarlos en cada endpoint.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { MeResponse } from '@shared/types';
import type { Permission, Role } from '@shared/roles';
import { APP_MODE } from '@/config/app';
import type { GmApi } from '@/services/api/types';
import { liveApi } from '@/services/api/liveApi';
import { createDemoApi, DEMO_ROLE_KEY } from '@/services/api/demoApi';

type Status = 'loading' | 'anonymous' | 'authenticated' | 'error';

interface AuthState {
  status: Status;
  me: MeResponse | null;
  error: string | null;
  api: GmApi;
  mode: 'demo' | 'live';
  has: (p: Permission) => boolean;
  primaryRole: Role | null;
  login: (email: string, password: string) => Promise<void>;
  loginDemo: (role: Role) => Promise<void>;
  logout: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  refreshMe: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

function readDemoRole(): Role | null {
  try {
    return (sessionStorage.getItem(DEMO_ROLE_KEY) as Role | null) ?? null;
  } catch {
    return null;
  }
}

const AUTH_MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'Correo o contraseña incorrectos.',
  'auth/wrong-password': 'Correo o contraseña incorrectos.',
  'auth/user-not-found': 'Correo o contraseña incorrectos.',
  'auth/user-disabled': 'El usuario está desactivado. Contacte a su administrador.',
  'auth/too-many-requests': 'Demasiados intentos. Espere unos minutos e intente nuevamente.',
  'auth/network-request-failed': 'Sin conexión. Verifique su red.',
  'auth/invalid-email': 'El correo no es válido.',
  'auth/operation-not-allowed': 'El inicio de sesión con correo y contraseña no está activado en Firebase (Authentication → Método de acceso).',
  'auth/configuration-not-found': 'Firebase Authentication aún no está activado en el proyecto (Authentication → Comenzar → Correo/contraseña).',
  'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'La configuración web de Firebase no es válida.',
};

export function AuthProvider({ children, apiOverride }: { children: ReactNode; apiOverride?: GmApi }) {
  const demoRole = useRef<Role | null>(readDemoRole());
  const api = useMemo<GmApi>(() => apiOverride ?? (APP_MODE === 'demo' ? createDemoApi(() => demoRole.current) : liveApi), [apiOverride]);
  const [status, setStatus] = useState<Status>('loading');
  const [me, setMe] = useState<MeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadMe = useCallback(async () => {
    try {
      const m = await api.getMe();
      setMe(m);
      setError(null);
      setStatus('authenticated');
    } catch (e) {
      setMe(null);
      setError((e as Error).message);
      setStatus(api.mode === 'demo' ? 'anonymous' : 'error');
    }
  }, [api]);

  useEffect(() => {
    if (api.mode === 'demo') {
      if (demoRole.current) void loadMe();
      else setStatus('anonymous');
      return;
    }
    let unsub = () => {};
    void (async () => {
      try {
        const { getFirebaseAuth } = await import('@/services/firebase');
        const { onAuthStateChanged } = await import('firebase/auth');
        unsub = onAuthStateChanged(getFirebaseAuth(), (user) => {
          if (user) void loadMe();
          else {
            setMe(null);
            setStatus('anonymous');
          }
        });
      } catch (e) {
        setError((e as Error).message);
        setStatus('error');
      }
    })();
    return () => unsub();
  }, [api, loadMe]);

  const login = useCallback(async (email: string, password: string) => {
    const { getFirebaseAuth } = await import('@/services/firebase');
    const { signInWithEmailAndPassword } = await import('firebase/auth');
    try {
      await signInWithEmailAndPassword(getFirebaseAuth(), email, password);
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      throw new Error(AUTH_MESSAGES[code] ?? `No fue posible iniciar sesión${code ? ` (${code})` : ''}.`);
    }
  }, []);

  const loginDemo = useCallback(
    async (role: Role) => {
      demoRole.current = role;
      try {
        sessionStorage.setItem(DEMO_ROLE_KEY, role);
      } catch {
        /* almacenamiento no disponible */
      }
      setStatus('loading');
      await loadMe();
    },
    [loadMe],
  );

  const logout = useCallback(async () => {
    if (api.mode === 'demo') {
      demoRole.current = null;
      try {
        sessionStorage.removeItem(DEMO_ROLE_KEY);
      } catch {
        /* */
      }
      setMe(null);
      setStatus('anonymous');
      return;
    }
    const { getFirebaseAuth } = await import('@/services/firebase');
    const { signOut } = await import('firebase/auth');
    await signOut(getFirebaseAuth());
  }, [api]);

  const resetPassword = useCallback(async (email: string) => {
    const { getFirebaseAuth } = await import('@/services/firebase');
    const { sendPasswordResetEmail } = await import('firebase/auth');
    try {
      await sendPasswordResetEmail(getFirebaseAuth(), email);
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      // No revelar si el correo existe.
      if (code === 'auth/user-not-found') return;
      throw new Error(AUTH_MESSAGES[code] ?? 'No fue posible enviar el correo de recuperación.');
    }
  }, []);

  const value = useMemo<AuthState>(() => {
    const perms = new Set(me?.permissions ?? []);
    const roles: Role[] = me?.globalRole ? ['SUPERADMIN'] : (me?.memberships.map((m) => m.role) ?? []);
    const order: Role[] = ['SUPERADMIN', 'ADMIN_CLIENTE', 'OPERADOR', 'VISUALIZADOR'];
    return {
      status,
      me,
      error,
      api,
      mode: api.mode,
      has: (p) => perms.has(p),
      primaryRole: order.find((r) => roles.includes(r)) ?? null,
      login,
      loginDemo,
      logout,
      resetPassword,
      refreshMe: loadMe,
    };
  }, [status, me, error, api, login, loginDemo, logout, resetPassword, loadMe]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return v;
}

export function useApi(): GmApi {
  return useAuth().api;
}

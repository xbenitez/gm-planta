export type AppMode = 'demo' | 'live';

/**
 * Modo explícito con VITE_APP_MODE. Si no se define: desarrollo → demo; build de producción → live
 * (así un despliegue nunca muestra datos simulados por omisión).
 */
export const APP_MODE: AppMode = import.meta.env.VITE_APP_MODE === 'live' || import.meta.env.VITE_APP_MODE === 'demo'
  ? import.meta.env.VITE_APP_MODE
  : import.meta.env.PROD
    ? 'live'
    : 'demo';

/** Zona horaria de visualización. Internamente todo se maneja en UTC (epoch ms). */
export const APP_TIMEZONE = 'America/Guayaquil';

/** Refresco del portal (no es la frecuencia de muestreo de los sensores). */
export const REFRESH_INTERVAL_MS = Math.max(15, Number(import.meta.env.VITE_REFRESH_INTERVAL_SECONDS || 60)) * 1000;

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

export const firebaseConfigured = !!(firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId);

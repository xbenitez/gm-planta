/**
 * Inicialización de Firebase Web (solo modo LIVE).
 * La configuración es pública por diseño; la seguridad la aplican
 * Firebase Auth + el backend + las reglas de Firestore.
 */
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { firebaseConfig, firebaseConfigured } from '@/config/app';

let app: FirebaseApp | null = null;
let auth: Auth | null = null;

export function getFirebaseAuth(): Auth {
  if (!firebaseConfigured) throw new Error('Firebase no está configurado (ver frontend/.env.example).');
  if (!app) {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    auth.languageCode = 'es';
    if (import.meta.env.VITE_USE_AUTH_EMULATOR === 'true') connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  }
  return auth!;
}

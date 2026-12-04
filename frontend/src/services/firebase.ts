/**
 * Inicialización de Firebase Web (solo modo LIVE).
 * La configuración es pública por diseño; la seguridad la aplican
 * Firebase Auth y las reglas de Firestore (firestore.rules).
 */
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signOut, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';
import { firebaseConfig, firebaseConfigured } from '@/config/app';

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
const useEmulators = import.meta.env.VITE_USE_AUTH_EMULATOR === 'true';

function ensure() {
  if (!firebaseConfigured) throw new Error('Firebase no está configurado (ver frontend/.env.example).');
  if (!app) {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    auth.languageCode = 'es';
    db = getFirestore(app);
    if (useEmulators) {
      connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      connectFirestoreEmulator(db, '127.0.0.1', 8080);
    }
  }
}

export function getFirebaseAuth(): Auth {
  ensure();
  return auth!;
}

export function getDb(): Firestore {
  ensure();
  return db!;
}

/**
 * Crea una cuenta de Firebase Auth SIN cerrar la sesión del administrador
 * (usa una instancia secundaria temporal). Se usa para credenciales de
 * dispositivos y para dar de alta usuarios.
 */
export async function createAuthAccount(email: string, password: string): Promise<string> {
  ensure();
  const secondary = initializeApp(firebaseConfig, `gm-provision-${Date.now()}`);
  try {
    const a = getAuth(secondary);
    if (useEmulators) connectAuthEmulator(a, 'http://127.0.0.1:9099', { disableWarnings: true });
    const cred = await createUserWithEmailAndPassword(a, email, password);
    const uid = cred.user.uid;
    await signOut(a);
    return uid;
  } finally {
    await deleteApp(secondary);
  }
}

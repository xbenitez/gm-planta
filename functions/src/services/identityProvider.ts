/**
 * Abstracción de Firebase Authentication (Admin SDK).
 * Permite verificar ID tokens y administrar usuarios desde el backend,
 * y sustituirse por una implementación falsa en pruebas.
 */
import type { Auth } from 'firebase-admin/auth';

export interface VerifiedToken {
  uid: string;
  email: string | null;
}

export interface IdentityProvider {
  verifyIdToken(token: string): Promise<VerifiedToken>;
  createUser(input: { email: string; displayName: string }): Promise<{ uid: string }>;
  updateUser(uid: string, input: { displayName?: string; disabled?: boolean }): Promise<void>;
  /** Enlace para que el usuario defina su contraseña (no se envía por correo automáticamente). */
  generatePasswordResetLink(email: string): Promise<string>;
  revokeSessions(uid: string): Promise<void>;
}

export class FirebaseIdentityProvider implements IdentityProvider {
  constructor(private readonly auth: Auth) {}

  async verifyIdToken(token: string): Promise<VerifiedToken> {
    // checkRevoked = true: respeta desactivaciones y revocaciones de sesión.
    const decoded = await this.auth.verifyIdToken(token, true);
    return { uid: decoded.uid, email: decoded.email ?? null };
  }

  async createUser(input: { email: string; displayName: string }) {
    const rec = await this.auth.createUser({ email: input.email, displayName: input.displayName, emailVerified: false, disabled: false });
    return { uid: rec.uid };
  }

  async updateUser(uid: string, input: { displayName?: string; disabled?: boolean }) {
    await this.auth.updateUser(uid, input);
  }

  generatePasswordResetLink(email: string) {
    return this.auth.generatePasswordResetLink(email);
  }

  revokeSessions(uid: string) {
    return this.auth.revokeRefreshTokens(uid);
  }
}

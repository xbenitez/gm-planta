/**
 * Notificaciones por correo (segunda etapa).
 * El proveedor es configurable. Mientras no exista uno configurado,
 * NO se simula ningún envío: el evento queda con estado PENDIENTE_PROVEEDOR.
 */
import type { AlertEvent } from '../shared/types';

export interface NotificationResult {
  status: AlertEvent['notificationStatus'];
  detail?: string;
}

export interface Notifier {
  readonly configured: boolean;
  notifyAlert(event: AlertEvent, recipients: string[]): Promise<NotificationResult>;
}

export class NotConfiguredNotifier implements Notifier {
  readonly configured = false;
  async notifyAlert(): Promise<NotificationResult> {
    return { status: 'PENDIENTE_PROVEEDOR', detail: 'No hay proveedor de correo configurado.' };
  }
}

/**
 * Punto de extensión: implementar aquí un proveedor real (SendGrid, Resend,
 * Amazon SES, SMTP...) leyendo su API key desde Secret Manager.
 * Ver docs/configuration.md → "Notificaciones por correo".
 */

import type { AppConfig } from '../config/env';
import type { DataStore } from '../repositories/dataStore';
import type { IdentityProvider } from '../services/identityProvider';
import type { ThingsboardService } from '../services/thingsboardService';
import type { Notifier } from '../services/notificationService';

export interface AppDeps {
  config: AppConfig;
  store: DataStore;
  identity: IdentityProvider;
  tb: ThingsboardService;
  notifier: Notifier;
  now: () => number;
  logger?: { error: (...a: unknown[]) => void; info?: (...a: unknown[]) => void };
}

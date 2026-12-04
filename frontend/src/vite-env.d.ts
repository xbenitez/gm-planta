/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_APP_MODE?: 'demo' | 'live';
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_REFRESH_INTERVAL_SECONDS?: string;
  readonly VITE_USE_AUTH_EMULATOR?: string;
  readonly VITE_API_PROXY_TARGET?: string;
  readonly VITE_BASE_PATH?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}

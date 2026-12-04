/**
 * Servidor Node independiente (plan gratuito): misma API Express que Cloud Functions,
 * ejecutable en Render u otro servicio Node. Variables:
 *   PORT, FIREBASE_PROJECT_ID, FIREBASE_SERVICE_ACCOUNT, THINGSBOARD_API_KEY, ALLOWED_ORIGINS, ...
 */
import { initAdminFromEnv } from './firebaseAdmin';
import { buildDeps } from './config/deps';
import { createApp } from './app';

initAdminFromEnv();
const deps = buildDeps({
  thingsboardApiKey: process.env.THINGSBOARD_API_KEY,
  logger: { error: (...a: unknown[]) => console.error(...a), info: (...a: unknown[]) => console.log(...a) },
});
if (!deps.config.allowedOrigins.length) {
  console.warn('ALLOWED_ORIGINS vacío: el navegador no podrá llamar a la API desde otro dominio.');
}
const app = createApp(deps);
const port = Number(process.env.PORT || 8080);
app.listen(port, () => {
  console.log(`GM_PLANTA API escuchando en el puerto ${port} · ThingsBoard ${deps.tb.configured ? 'configurado' : 'NO configurado'}`);
});

/**
 * Construcción de la aplicación Express (independiente de Firebase
 * para poder probarla con dependencias simuladas).
 */
import express, { type Express } from 'express';
import type { AppDeps } from './routes/deps';
import { authenticate } from './middleware/authentication';
import { rateLimit } from './middleware/rateLimit';
import { errorHandler } from './middleware/errorHandler';
import { portalRouter } from './routes/portal';
import { adminRouter } from './routes/admin';

export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use(express.json({ limit: '100kb' }));

  // Cabeceras de seguridad básicas.
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // CORS restringido: en producción frontend y API comparten dominio (Hosting → Functions).
  app.use((req, res, next) => {
    const origin = req.header('origin');
    if (origin && deps.config.allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });

  const api = express.Router();

  api.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'gm-planta-api',
      time: new Date(deps.now()).toISOString(),
      timezone: deps.config.timezone,
      thingsboardConfigured: deps.tb.configured,
    });
  });

  api.use(authenticate(deps.identity, deps.store));
  api.use(rateLimit(deps.config.rateLimitPerMinute, deps.now));
  api.use(portalRouter(deps));
  api.use('/admin', adminRouter(deps));
  api.use((_req, res) => res.status(404).json({ error: { code: 'NO_ENCONTRADO', message: 'Endpoint no encontrado.' } }));

  app.use('/api', api);
  app.use(errorHandler(deps.logger));
  return app;
}

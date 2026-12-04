# Arquitectura técnica de GM_PLANTA

## 1. Visión general

```
┌──────────────┐  MQTT 1883  ┌───────────────────┐  REST HTTPS            ┌─────────────────────────────┐
│ ESP8266 +    │────────────▶│ ThingsBoard Cloud │◀───────────────────────│ Backend GM_PLANTA           │
│ sensores MQ  │             │ (telemetría)      │ X-Authorization:       │ Cloud Functions 2.ª gen.    │
└──────────────┘             └───────────────────┘ ApiKey (Secret Mgr)    │ Express + Admin SDK         │
                                                                          │  · authentication (ID token)│
                                                                          │  · authorization (niveles)  │
                                                                          │  · thingsboardService       │
                                                                          │  · alertas / reportes       │
                                                                          └──────┬───────────────┬──────┘
                                                                                 │               │
                                                                         Firestore (config,   Firebase Auth
                                                                         permisos, alertas,   (usuarios)
                                                                         auditoría)
                                                                                 ▲
                                                           /api/** (mismo dominio, rewrite de Hosting)
                                                                                 │
                                                                  ┌──────────────┴─────────────┐
                                                                  │ React SPA (Firebase Hosting)│
                                                                  └────────────────────────────┘
```

- **ThingsBoard** es la fuente principal de telemetría histórica. GM_PLANTA **no** duplica el histórico en Firestore.
- **Firestore** guarda solo lo propio de GM_PLANTA: organizaciones, instalaciones, dispositivos, sensores, usuarios, membresías (niveles), reglas y eventos de alerta, reportes y auditoría.
- **Frontend y backend** comparten dominio: Hosting reescribe `/api/**` a la función `api`, así no hace falta CORS abierto.

## 2. Decisiones técnicas

| Decisión | Motivo |
|---|---|
| Código compartido en `functions/src/shared` (roles, permisos, tipos, utilidades de telemetría) importado por el frontend con el alias `@shared` | Una única definición de niveles/permisos para menús, rutas y endpoints. Vive dentro de `functions/` porque Cloud Functions solo despliega esa carpeta. |
| `createApp(deps)` con inyección de dependencias (DataStore, IdentityProvider, ThingsboardService, Notifier) | Permite probar toda la API con dobles y con emuladores reales sin cambiar código. |
| `DataStore` con dos implementaciones (`FirestoreStore`, `MemoryStore`) | Producción vs. pruebas. |
| Componentes UI estilo **shadcn/ui** escritos en el repo (`frontend/src/components/ui`) con `class-variance-authority` + `tailwind-merge` | Misma convención que shadcn (incluye `components.json` para seguir agregando componentes con su CLI), sin depender de red al compilar. |
| Colores como variables CSS (`--gm-*`) + `src/config/brand.ts` | Cambiar logotipo y colores corporativos sin tocar componentes. |
| Modo DEMO implementado como otro cliente del mismo contrato `GmApi` | La UI es idéntica; los datos simulados nunca se mezclan con LIVE. En LIVE, un error de ThingsBoard se muestra como error real. |
| Timestamps en UTC (epoch ms); visualización en `America/Guayaquil` | Requisito del proyecto. Ecuador continental no tiene horario de verano (UTC-5). |

## 3. Backend

```
functions/src/
├── index.ts                  Funciones: api (HTTP), evaluateAlerts (cada 15 min), dailyReports, weeklyReports
├── app.ts                    Express: seguridad, CORS, /api/health, autenticación, rate limit, routers
├── config/env.ts             Configuración no sensible
├── middleware/               authentication · authorization · rateLimit · errorHandler
├── routes/portal.ts          /me, /roles, instalaciones, dispositivos, telemetría, alertas, reportes
├── routes/admin.ts           /admin/* clientes, instalaciones, dispositivos, reglas, usuarios, auditoría
├── services/
│   ├── thingsboardService.ts REST ThingsBoard: timeout, reintentos, caché, normalización, errores
│   ├── telemetryService.ts   Estado de actualización, históricos, estadísticas
│   ├── accessService.ts      Contexto de acceso y comprobaciones org/instalación/dispositivo/acción
│   ├── userService.ts        Usuarios por niveles (jerarquía, auditoría)
│   ├── alertService.ts       Evaluación de reglas, persistencia, deduplicación, cierre automático
│   ├── reportService.ts      Resúmenes y CSV
│   ├── notificationService.ts Proveedor de correo configurable (no simula envíos)
│   └── intelligence/         Arquitectura de GM_PLANTA INTELLIGENCE
├── repositories/             DataStore, FirestoreStore, MemoryStore
├── validators/schemas.ts     zod: parámetros, cuerpos, rangos de fechas y límites
├── scheduled/reports.ts      Reportes automáticos en servidor
└── shared/                   roles.ts · types.ts · telemetry.ts (compartido con el frontend)
```

### 3.1 Flujo de una solicitud

1. `authentication`: exige `Authorization: Bearer <ID token>`, lo verifica con Admin SDK (`checkRevoked = true`), carga el perfil (`users/{uid}`) y membresías activas. Usuario inexistente o inactivo → 403.
2. `rateLimit`: 120 solicitudes/min por usuario (configurable).
3. `requirePermission(p)`: el usuario debe tener el permiso en al menos una organización.
4. Controlador: valida entrada con zod y comprueba el permiso **sobre el recurso concreto** (organización → instalación → dispositivo). Si no tiene acceso al dispositivo responde **404** (no revela su existencia).
5. Si corresponde, consulta ThingsBoard desde el servidor y normaliza la respuesta.

### 3.2 Integración ThingsBoard

| Función | Endpoint ThingsBoard |
|---|---|
| Descubrir claves | `GET /api/plugins/telemetry/DEVICE/{id}/keys/timeseries` |
| Últimos valores | `GET /api/plugins/telemetry/DEVICE/{id}/values/timeseries?keys=…` |
| Históricos | mismo endpoint con `startTs`, `endTs`, `limit`, `agg`, `interval`, `orderBy` |

- Autenticación preferida: `X-Authorization: ApiKey <THINGSBOARD_API_KEY>` (Secret Manager). Alternativa: JWT obtenido en el servidor con `THINGSBOARD_USERNAME`/`THINGSBOARD_PASSWORD`, renovado automáticamente.
- Timeout 10 s, hasta 2 reintentos con espera exponencial solo para errores transitorios (timeout, conexión, 5xx, 429).
- Errores mapeados a mensajes en español: credencial inválida, sin permisos, dispositivo inexistente, límite de solicitudes, servicio no disponible, timeout, conexión.
- Normalización: valores de texto → número solo si son numéricos completos; nulos y textos se conservan como `raw` sin inventar ceros; timestamps inválidos se descartan. **Nunca** se convierte ADC/voltaje en ppm.
- Agregación automática para rangos largos: ≤2 días sin agregar; ≤8 días promedio 1 h; ≤31 días promedio 3 h; más, promedio diario. Límite de puntos y de 93 días por consulta.
- Caché de últimos valores 30 s por instancia.

### 3.3 Estado de actualización

`RECIENTE` si la última medición está dentro de *intervalo esperado × factor* (factor 2 por defecto, configurable por dispositivo). Otros estados: `ATRASADO`, `SIN_MEDICIONES`, `ERROR_CONSULTA`, `DESCONOCIDO` (sin intervalo configurado), `NO_CONFIGURADO` (sin ID de ThingsBoard). **No** se infiere conectividad MQTT a partir de un último valor.

## 4. Modelo de datos (Firestore)

| Colección | Campos principales |
|---|---|
| `organizations/{id}` | name, status, createdAt |
| `installations/{id}` | organizationId, name, location, description, status, createdAt |
| `devices/{id}` | organizationId, installationId, thingsboardDeviceId (null = pendiente), name, description, hardware, expectedReportIntervalMinutes (null = sin verificar), staleFactor, status, createdAt, updatedAt |
| `sensors/{id}` | deviceId, organizationId, telemetryKey, name, variable, channel, description, unit, calibrationStatus, minDisplay, maxDisplay, visible, order |
| `users/{uid}` | email, displayName, globalRole (`SUPERADMIN` \| null), active, createdAt |
| `memberships/{orgId}_{uid}` | userId, organizationId, role, installationIds (null = todas), active, createdAt |
| `alertRules/{id}` | organizationId, deviceId, telemetryKey, name, condition, threshold, severity, persistenceSamples, notifyEmail, enabled |
| `alertEvents/{id}` | organizationId, installationId, deviceId, ruleId, type, telemetryKey, severity, value, uncalibrated, message, dedupKey, status, createdAt, lastSeenAt, acknowledgedAt/By, closedAt, notificationStatus |
| `reports/{id}` | organizationId, installationId, deviceId, periodStart, periodEnd, generatedAt, generatedBy, status, format, summary |
| `auditLogs/{id}` | actorId, organizationId, action, target, details, timestamp |

Ajustes respecto a la propuesta inicial: `users` separado de `memberships` (un usuario puede pertenecer a varias organizaciones con distinto nivel), `installationIds` en la membresía (autorización por instalación), `uncalibrated`/`dedupKey`/`notificationStatus` en eventos, `staleFactor` por dispositivo.

Índices compuestos en `firestore.indexes.json`. Reglas de seguridad: **acceso directo denegado** a todas las colecciones; el backend usa Admin SDK.

## 5. Alertas

- Reglas por umbral (`>`, `≥`, `<`, `≤`) con persistencia de N lecturas consecutivas; reglas de ausencia de datos (minutos o intervalo × factor); eventos de error de integración automáticos.
- Evaluación en el servidor cada 15 min (`evaluateAlerts`). Una sola alerta abierta por condición (`dedupKey`); se actualiza `lastSeenAt` mientras persiste y se **cierra** automáticamente al normalizarse.
- Las alertas sobre variables sin calibración se marcan `uncalibrated` y se muestran como "lectura sin calibración".
- No hay umbrales por defecto: los define un administrador con validación técnica.
- Notificación por correo: si no hay proveedor, el evento queda `PENDIENTE_PROVEEDOR`; jamás se marca como enviado.
- Tendencias: tipo `TENDENCIA` reservado para la fase de IA.

## 6. GM_PLANTA INTELLIGENCE (preparado)

`functions/src/services/intelligence/types.ts` define el contrato: la IA recibe solo **evidencias** (estadísticas con período, dispositivo, variable, unidad y estado de calibración), y cada resultado debe citar evidencias existentes (`validateInsights`). Se excluyen variables sin unidad o con muestras insuficientes (`eligibleEvidence`). No hay integración con modelos de pago todavía.

## 7. Seguridad

HTTPS obligatorio (Hosting/Functions), Firebase Auth, verificación de token en cada solicitud, autorización por organización/instalación/dispositivo/acción, validación zod, errores sin secretos, Secret Manager, CORS restringido, rate limiting, auditoría, mínimo privilegio, límites de consulta, `.gitignore` para credenciales, cabeceras de seguridad en Hosting.

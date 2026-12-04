# Configuración

> Nunca coloque credenciales reales en el repositorio. Los archivos `.env` están en `.gitignore`; solo se versionan los `.env.example`.

## 1. Frontend (`frontend/.env`)

Copie `frontend/.env.example` a `frontend/.env`:

| Variable | Descripción |
|---|---|
| `VITE_APP_MODE` | `live` (Firebase + backend) o `demo` (datos simulados locales). |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` | Configuración **pública** de la app web de Firebase (Consola → Configuración del proyecto → Tus apps). No son secretos administrativos. |
| `VITE_REFRESH_INTERVAL_SECONDS` | Refresco del portal (60 por defecto). No es la frecuencia de muestreo de los sensores. |
| `VITE_API_PROXY_TARGET` | Solo desarrollo con emuladores: `http://127.0.0.1:5001/<proyecto>/us-central1/api`. |
| `VITE_USE_AUTH_EMULATOR` | `true` para usar el emulador de Auth en desarrollo. |

**Prohibido:** variables `VITE_*` con la API key de ThingsBoard u otros secretos (todo lo `VITE_*` termina en el navegador).

## 2. Backend (`functions/.env`)

Copie `functions/.env.example` a `functions/.env` (valores no sensibles):

| Variable | Por defecto |
|---|---|
| `THINGSBOARD_URL` | `https://thingsboard.cloud` |
| `APP_TIMEZONE` | `America/Guayaquil` |
| `FUNCTIONS_REGION` | `us-central1` (si la cambia, actualice también `firebase.json` → rewrites) |
| `ALLOWED_ORIGINS` | vacío (mismo dominio vía Hosting) |
| `MAX_HISTORY_POINTS`, `MAX_HISTORY_DAYS`, `LATEST_CACHE_TTL_MS`, `RATE_LIMIT_PER_MINUTE`, `TB_TIMEOUT_MS`, `TB_MAX_RETRIES` | ver `.env.example` |

`FIREBASE_PROJECT_ID` lo proporciona Cloud Functions automáticamente.

## 3. Secreto de ThingsBoard (Secret Manager)

1. En ThingsBoard Cloud, cree (o use) un usuario técnico con permisos **mínimos**: lectura de telemetría de los dispositivos de GM_PLANTA. No use la cuenta del propietario.
2. Genere una **API key** para ese usuario.
3. Guárdela en Secret Manager:

```bash
firebase functions:secrets:set THINGSBOARD_API_KEY
# pegue la clave cuando la CLI la solicite (no queda en el historial ni en el repo)
```

Si su plan de ThingsBoard no admite API keys, la alternativa es JWT gestionado por el servidor: defina `THINGSBOARD_USERNAME` y `THINGSBOARD_PASSWORD` como secretos y agréguelos a `secrets: [...]` en `functions/src/index.ts`. El backend obtiene y renueva el token sin exponerlo.

Mientras el secreto no exista, `/api/health` indica `thingsboardConfigured: false` y los monitores muestran "Error de consulta: integración no configurada" (nunca datos simulados).

## 4. Registro de los dispositivos (MONITOR#1, #2, #3)

El seed crea los tres monitores **pendientes de vinculación** (sin ID de ThingsBoard ni variables inventadas). Para vincularlos:

1. En ThingsBoard → Dispositivos → abra el dispositivo → copie su **ID** (UUID).
2. En GM_PLANTA (Superadministrador) → **Administración → Dispositivos** → editar el monitor.
3. Pegue el ID y pulse **Consultar claves**: el backend lista las claves de telemetría reales.
4. Seleccione las claves a mostrar y complete por cada una: nombre del sensor, variable/etiqueta, canal (AIN1…), unidad real enviada por el firmware (ADC, V, índice…), estado de calibración, rango de visualización, visible.
5. Indique la **frecuencia esperada** (MONITOR#1: 45 min; MONITOR#2 y #3: tras verificar el firmware) y el factor de atraso (2 por defecto).
6. Guardar. El dispositivo pasa a "Vinculado".

Recomendaciones por dispositivo:

- **MONITOR#1 (MQ-7):** si el firmware envía ADC o voltaje, use esa unidad y "Sin calibrar". Solo use `ppm` con una calibración documentada.
- **MONITOR#2 (ADS1115 0x49):** una variable por canal AIN1 (MQ-7), AIN2 (MQ-135, etiqueta "Indicador multigás", no CO₂/NH₃), AIN3 (MQ-4).
- **MONITOR#3 (2 × ADS1115):** registre solo las claves que confirme en ThingsBoard. Puede agregar canales más adelante sin cambiar código.

## 5. Desarrollo local con emuladores (modo LIVE)

Requiere Java 11+ y Firebase CLI.

```bash
cp functions/.env.example functions/.env
cp frontend/.env.example frontend/.env
# En frontend/.env:
#   VITE_APP_MODE=live
#   VITE_FIREBASE_API_KEY=demo-key
#   VITE_FIREBASE_AUTH_DOMAIN=localhost
#   VITE_FIREBASE_PROJECT_ID=demo-gm-planta
#   VITE_FIREBASE_APP_ID=demo
#   VITE_USE_AUTH_EMULATOR=true
#   VITE_API_PROXY_TARGET=http://127.0.0.1:5001/demo-gm-planta/us-central1/api

npm --prefix functions run build
firebase emulators:start --project demo-gm-planta          # terminal 1
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
  npm run seed -- --project demo-gm-planta --superadmin-email admin@local.test   # terminal 2 (imprime enlace de contraseña)
npm --prefix frontend run dev                               # terminal 3 → http://localhost:5173
```

Para probar contra ThingsBoard real en local, cree `functions/.secret.local` con `THINGSBOARD_API_KEY=...` (ignorado por git).

## 6. Notificaciones por correo

`functions/src/services/notificationService.ts` define la interfaz `Notifier`. Para activarla: implemente un proveedor (SendGrid, Resend, Amazon SES o SMTP), guarde su API key en Secret Manager y sustituya `NotConfiguredNotifier` en `index.ts`. Hasta entonces los eventos con notificación solicitada quedan en estado **"Pendiente de proveedor"**.

## 7. Identidad visual

Edite `frontend/src/config/brand.ts` (nombre, lema, logotipo, colores). Los colores se aplican como variables CSS `--gm-*` en toda la plataforma.

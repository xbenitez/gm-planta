# Despliegue en Firebase

## Requisitos

- Proyecto Firebase con plan **Blaze** (Cloud Functions 2.ª gen., Secret Manager y Cloud Scheduler requieren facturación).
- Firebase CLI: `npm i -g firebase-tools` y `firebase login`.
- Node.js 22.

## 1. Preparar el proyecto Firebase (una sola vez)

1. Consola Firebase → crear proyecto.
2. **Authentication** → Método de acceso → habilitar **Correo electrónico/contraseña**. Plantillas → idioma español.
3. **Firestore Database** → crear en modo producción (región cercana, p. ej. `us-east1` o `southamerica-east1`).
4. **Configuración del proyecto → Tus apps → Web** → registrar app y copiar la configuración pública a `frontend/.env`.
5. Vincular el repositorio al proyecto:

```bash
cp .firebaserc.example .firebaserc   # editar "default" con el ID real del proyecto
# o bien: firebase use --add
```

## 2. Configuración y secretos

```bash
cp functions/.env.example functions/.env       # ajustar si es necesario
cp frontend/.env.example frontend/.env         # VITE_APP_MODE=live + configuración web de Firebase
firebase functions:secrets:set THINGSBOARD_API_KEY
```

## 3. Construir y probar

```bash
npm run install:all
npm test
npm run build
```

## 4. Desplegar

```bash
firebase deploy --only firestore            # reglas e índices
firebase deploy --only functions            # api, evaluateAlerts, dailyReports, weeklyReports
firebase deploy --only hosting              # frontend (frontend/dist)
# o todo junto:
npm run deploy
```

`firebase.json` ya configura: SPA servida desde `frontend/dist`, `/api/**` → función `api` (us-central1) en el **mismo dominio**, y cabeceras de seguridad (HSTS, nosniff, X-Frame-Options, Referrer-Policy).

## 5. Datos iniciales

Con credenciales de administrador de Google Cloud (`gcloud auth application-default login`):

```bash
npm run seed -- --project <ID_PROYECTO> --superadmin-email <correo-del-superadmin> \
  --org "Nombre del cliente" --installation "Planta principal"
```

Crea la organización, la instalación, MONITOR#1-3 pendientes de vinculación y el Superadministrador (imprime un enlace para definir su contraseña si la cuenta es nueva). Es idempotente: no sobrescribe dispositivos ya vinculados.

## 6. Verificación posterior

1. `https://<proyecto>.web.app/api/health` → `{"status":"ok", "thingsboardConfigured": true}`.
2. Ingresar como Superadministrador → Administración → Dispositivos → vincular cada monitor (ver configuration.md §4).
3. Dashboard: los monitores deben mostrar la **fecha real** de su última medición.
4. Crear usuarios de prueba de cada nivel y verificar que el menú y los permisos corresponden.
5. Revisar en Cloud Logging que no aparezcan errores `TB_AUTENTICACION` / `TB_PERMISOS`.

## 7. Modo demostración publicado (opcional)

Para publicar una demo separada sin Firebase/ThingsBoard: `npm --prefix frontend run build:demo` y desplegar `frontend/dist` en un sitio de Hosting distinto. Siempre muestra "MODO DEMOSTRACIÓN — DATOS SIMULADOS".

## 8. Costos y límites

- Cloud Functions: instancias máximas 10 para `api` (ajustable en `index.ts`).
- Cloud Scheduler: 3 tareas (alertas cada 15 min, reporte diario 06:00, semanal lunes 06:30, hora de Ecuador).
- ThingsBoard Cloud: el backend cachea últimos valores 30 s y limita puntos por consulta para respetar los límites de la API.

## 9. Publicación automática desde GitHub

El repositorio incluye tres flujos en `.github/workflows/`:

| Flujo | Qué hace | Requisitos |
|---|---|---|
| `ci.yml` | Compila y ejecuta las pruebas en cada push y pull request. | Ninguno. |
| `pages-demo.yml` | Publica el **modo demostración** en GitHub Pages: `https://<usuario>.github.io/gm-planta/`. | Settings → Pages → Source: **GitHub Actions**. |
| `firebase-deploy.yml` | Despliega la plataforma **real (LIVE)** en Firebase en cada push a `main`. | Variables y secreto descritos abajo. Si no existen, el flujo se omite. |

> GitHub Pages solo sirve archivos estáticos. No puede ejecutar el backend ni proteger la API key de ThingsBoard, por eso allí solo se publica la demostración. La plataforma real se publica en Firebase.

### Configurar el despliegue a Firebase desde GitHub

1. Google Cloud Console (proyecto de Firebase) → **IAM y administración → Cuentas de servicio** → crear `github-deploy` con los roles: *Firebase Admin*, *Cloud Functions Admin*, *Service Account User*, *Cloud Run Admin*, *Artifact Registry Administrator*, *Secret Manager Viewer* y *Cloud Scheduler Admin*. Crear una clave JSON.
2. GitHub → repositorio → **Settings → Secrets and variables → Actions**:
   - **Secrets** → `FIREBASE_SERVICE_ACCOUNT`: pegar el contenido completo del JSON.
   - **Variables** → `FIREBASE_PROJECT_ID`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_APP_ID` (configuración pública de la app web).
3. El secreto `THINGSBOARD_API_KEY` se crea una sola vez con `firebase functions:secrets:set THINGSBOARD_API_KEY` (no va en GitHub).
4. Pestaña **Actions** → "Desplegar en Firebase" → **Run workflow** (o hacer push a `main`).

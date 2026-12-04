# Puesta en marcha (plan gratuito)

Todo funciona con **Firebase Spark (gratis)** y **GitHub Actions**. No hace falta plan Blaze ni tarjeta.

## 1. Firebase (una sola vez, en la consola)

1. **Authentication → Método de acceso → Correo electrónico/contraseña → Habilitar.**
2. **Firestore Database → Crear base de datos** en modo producción (región cercana, por ejemplo `us-east1`).
3. **Configuración del proyecto → Cuentas de servicio → Generar nueva clave privada.** Se descarga un JSON.
   No lo suba al repositorio ni lo pegue en chats.

La configuración web pública ya está en `frontend/.env.production` (proyecto `gmplanta`).

## 2. GitHub (Settings del repositorio)

**Settings → Secrets and variables → Actions → New repository secret:**

| Secreto | Valor |
|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | Todo el contenido del JSON descargado en el paso 1.3 |
| `SUPERADMIN_EMAIL` | Correo del superadministrador |

**Settings → Pages → Source: GitHub Actions** (ya configurado).

## 3. Publicar e inicializar

1. Cada `push` a `main` ejecuta:
   - **Publicar en GitHub Pages**: plataforma real en `https://<usuario>.github.io/gm-planta/` y demo en `/gm-planta/demo/`.
   - **Desplegar en Firebase**: plataforma en `https://gmplanta.web.app` + **reglas e índices de Firestore** (requiere `FIREBASE_SERVICE_ACCOUNT`).
   Si el secreto aún no existía, vuelva a ejecutar *Desplegar en Firebase* desde la pestaña **Actions → Run workflow**.
2. **Actions → Inicializar GM_PLANTA → Run workflow** (una vez): crea la organización, la instalación, MONITOR#1/2/3 con sus variables y el superadministrador.
3. Abra la plataforma, elija **¿Olvidó su contraseña?** con el correo del superadministrador y defina la contraseña desde el correo que llega.

## 4. Conectar los equipos

1. En la plataforma: **Administración → Dispositivos → Generar token** en `monitor-1` (y luego 2 y 3). Copie el bloque.
2. En el firmware de ese monitor, pegue el token en `secrets.h` (`DEVICE_TOKEN`). Ver [firmware/README.md](../firmware/README.md).
3. Cargue el sketch al ESP8266. En el monitor serie verá «Sesión iniciada en Firebase» y «Lectura enviada».
4. En la plataforma, el monitor pasa a **En línea** y el dashboard muestra los valores en tiempo real.

Para un equipo nuevo: **Agregar dispositivo** (ID + variables) → **Generar token** → firmware con ese ID y token.

## 5. Alertas

**Actions → Alertas programadas** corre cada 15 minutos (requiere `FIREBASE_SERVICE_ACCOUNT`). Las reglas se crean en la plataforma (**Alertas → Nueva regla**). No hay umbrales por defecto: definirlos requiere validación técnica.

## 6. Datos ficticios para revisar la plataforma (opcional)

**Actions → Datos ficticios (DEMO) → Run workflow → `cargar`** crea la organización «DEMO · Datos ficticios» con:

- 2 plantas, 4 dispositivos (`demo-monitor-1..4`, copias de las variables reales): dos «En línea», uno «Sin conexión reciente» y uno «Sin credencial».
- 14 días de histórico sintético; mientras existan, la tarea de alertas añade una lectura ficticia cada 15 min a los dos primeros.
- Un usuario por nivel con el alias `+demo-...` del correo del superadministrador (por ejemplo `nombre+demo-operador@gmail.com`). Cada uno define su contraseña con «¿Olvidó su contraseña?»; en Gmail el correo llega al mismo buzón.
- Reglas y eventos de alerta de ejemplo (umbrales **ficticios**, sin validación técnica).

**`borrar`** elimina todo lo DEMO (organización, plantas, dispositivos, histórico, usuarios, reglas, eventos, reportes y auditoría DEMO). No toca MONITOR#1/2/3 ni sus datos.

## Desarrollo local

```bash
npm run install:all
npm run dev:demo                 # demo con datos simulados
npm test                         # pruebas unitarias (tools + frontend)
npm run test:rules               # reglas de seguridad y protocolo del firmware con emuladores (requiere Java)
npm run emulators                # Auth + Firestore locales
# Frontend contra emuladores: VITE_USE_AUTH_EMULATOR=true VITE_FIREBASE_PROJECT_ID=demo-gm-planta ... npm --prefix frontend run dev
```

Alta inicial manual (alternativa al workflow):
`FIREBASE_SERVICE_ACCOUNT="$(cat cuenta.json)" npm run seed -- --project gmplanta --superadmin-email <correo>`

## Costos

Plan Spark: Hosting 10 GB, Firestore 1 GiB / 50 000 lecturas / 20 000 escrituras diarias, Auth sin costo para correo/contraseña.
GitHub Actions y Pages no tienen costo en repositorios públicos. Fuente: <https://firebase.google.com/pricing>.

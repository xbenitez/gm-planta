# Arquitectura de GM_PLANTA

Plataforma de monitoreo industrial **sin servidor y sin costo** (Firebase plan Spark + GitHub).
Los equipos ESP8266 envían sus mediciones **directamente** a Firebase; ThingsBoard ya no se usa.

```
ESP8266 (MONITOR#1/2/3)
  │  HTTPS verificado (raíces de Google)
  │  1) Firebase Auth: inicia sesión con el TOKEN del dispositivo
  │  2) Firestore REST: una escritura atómica por medición
  ▼
Firestore  ◀── reglas de seguridad (firestore.rules) = autorización de toda la plataforma
  ▲  tiempo real (onSnapshot) / consultas
  │
Frontend React (Firebase Hosting o GitHub Pages)  ── usuarios con Firebase Auth (correo/contraseña)
  ▲
GitHub Actions (Admin SDK): alertas cada 15 min · alta inicial · despliegue
```

## Piezas

| Pieza | Dónde | Qué hace |
|---|---|---|
| `frontend/` | Firebase Hosting / GitHub Pages | Dashboards, históricos, alertas, reportes CSV/PDF, administración. Modo LIVE (Firebase) y modo DEMO (datos simulados). |
| `firestore.rules` | Firestore | **Toda** la autorización: niveles, organizaciones, instalaciones y qué puede escribir cada dispositivo. |
| `firmware/` | ESP8266 | Medición de sensores y envío directo a Firestore (`common/gm_planta_cloud.h`). |
| `tools/` | GitHub Actions / PC | Evaluación de alertas (Admin SDK), alta inicial (seed) y pruebas de reglas con emuladores. |
| `shared/` | Común | Roles y permisos, tipos, catálogo de los 3 monitores, utilidades de telemetría e ingesta. |

## Modelo de datos (Firestore)

| Colección | Contenido | Quién escribe |
|---|---|---|
| `organizations/{id}` | Clientes | Superadministrador |
| `installations/{id}` | Plantas / sitios (`organizationId`) | Superadministrador |
| `devices/{deviceId}` | Configuración, variables (`sensors`), `credentialId`, `authUid`, `latest`, `lastSeenAt`, `attributes` | Superadministrador (configuración) · el propio dispositivo (`latest`, `lastSeenAt`, `attributes`) |
| `devices/{deviceId}/days/{AAAA-MM-DD}` | `readings: [{ ts, v: { clave: número } }]` (día UTC) | Solo el dispositivo (añadir al final) |
| `users/{uid}` | Perfil, `globalRole` (SUPERADMIN o null), `active` | Superadministrador / administrador de cliente (alta) |
| `memberships/{orgId}_{uid}` | Nivel por organización e instalaciones permitidas | Niveles superiores (estrictamente) |
| `alertRules/{id}` | Reglas (umbral con persistencia o ausencia de datos) | Administrador de cliente o superior |
| `alertEvents/{id}` | Eventos deduplicados; los usuarios solo los **confirman** | Tarea programada (Admin SDK) |
| `reports/{id}` | Resúmenes generados | Operador o superior |
| `auditLogs/{id}` | Auditoría | Cualquier usuario activo (solo sus propias acciones) |

**Un documento por día y dispositivo**: consultar 30 días cuesta ~30 lecturas. Con 3 equipos cada 30–45 min
(≈ 300 escrituras/día) el proyecto queda muy por debajo de la cuota gratuita (20 000 escrituras y 50 000 lecturas diarias).
Los días ya cerrados se guardan en memoria del navegador.

## Dispositivos: alta por ID y token (estilo ThingsBoard)

1. El superadministrador agrega el dispositivo con su **ID** (`monitor-4`) y sus variables (plantillas del catálogo o detección automática de las claves recibidas).
2. **Generar token** crea una cuenta de Firebase Auth exclusiva del dispositivo
   (`<ID>.<credencial>@dispositivos.gmplanta.app` + secreto aleatorio de 32 caracteres) y guarda en el dispositivo solo `credentialId` y `authUid`.
   El token `<credencial>.<secreto>` se muestra **una sola vez**.
3. Las reglas solo permiten escribir en `devices/{ID}` a la cuenta cuyo `authUid` coincide, y solo los campos `latest`, `lastSeenAt` (hora del servidor) y `attributes`; en el historial solo se puede **añadir** lecturas con fecha válida (±3 días).
4. **Nuevo token** o **Revocar** cambian `authUid`: el token anterior deja de funcionar al instante.

## Seguridad

- Sin servidores ni claves de terceros en el navegador. La configuración web de Firebase es pública por diseño.
- Las reglas niegan todo por defecto; cada colección valida nivel, organización e instalación. Probadas con el emulador en `tools/test/emulator/rules.test.ts` (incluye el envío REST exactamente como lo hace el ESP8266).
- Credenciales: Wi-Fi y token del equipo en `secrets.h` (ignorado por git); cuenta de servicio solo en secretos de GitHub.
- Sin datos simulados en modo LIVE: si algo falla se muestra el error real.

## Limitaciones conocidas (plan gratuito)

- Las alertas se evalúan cada ~15 min con GitHub Actions (GitHub puede retrasar la ejecución algunos minutos).
- No hay envío de correos de alerta hasta elegir un proveedor; el estado queda como `PENDIENTE_PROVEEDOR` (nunca se simula un envío).
- La autenticación con correo/contraseña está abierta a registros por API: una cuenta nueva **no ve nada** sin perfil y membresía, porque las reglas lo impiden.
- Lecturas sin calibración: los valores de MONITOR#3 en concentración son estimaciones del firmware histórico, marcados como tales.

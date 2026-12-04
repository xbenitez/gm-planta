# GM_PLANTA

**Plataforma Inteligente de Monitoreo Industrial** — *Inteligencia y Monitoreo Industrial en Tiempo Real*

Portal web privado y multiempresa para supervisar dispositivos IoT (ESP8266 + sensores MQ) cuya telemetría llega a **ThingsBoard Cloud** por MQTT. Los clientes usan únicamente GM_PLANTA: nunca acceden a ThingsBoard ni conocen sus credenciales.

> «Tiempo real» significa acceso a la información más reciente disponible. La plataforma respeta y muestra la frecuencia efectiva con la que transmite cada dispositivo.
>
> GM_PLANTA **no sustituye** sistemas certificados de detección de gases ni dispositivos de seguridad industrial.

```
ESP8266 + sensores ─MQTT─▶ ThingsBoard Cloud ─REST (API key, solo servidor)─▶ Backend GM_PLANTA (Cloud Functions)
                                                                                 │  Firebase Auth + Firestore
                                                                                 ▼
                                                                     React (Firebase Hosting, mismo dominio /api)
```

## Estado actual

| Área | Estado |
|---|---|
| Frontend React + TS + Vite + Tailwind (dark, responsive, español) | ✅ Implementado |
| Modo DEMO con datos simulados claramente identificados | ✅ Implementado |
| Backend Express en Cloud Functions 2.ª gen. | ✅ Implementado y probado |
| Firebase Auth (correo/contraseña, recuperación, rutas protegidas) | ✅ Implementado · probado con emulador |
| **Usuarios y acceso por niveles** (Superadmin, Admin. de cliente, Operador, Visualizador) | ✅ Implementado y probado |
| Autorización por organización / instalación / dispositivo / acción en cada endpoint | ✅ Implementado y probado |
| Integración ThingsBoard REST (claves, últimos valores, históricos, agregación, errores) | ✅ Implementado · probado con respuestas simuladas · **pendiente de probar con la API key real** |
| Alertas (umbral, ausencia de datos, error de integración, deduplicación) | ✅ Implementado y probado |
| Reportes (CSV, PDF, diarios/semanales programados) | ✅ Implementado |
| Notificaciones por correo | 🟡 Arquitectura lista; falta elegir proveedor (no se simulan envíos) |
| GM_PLANTA INTELLIGENCE (IA) | 🟡 Arquitectura preparada, sin proveedor integrado |
| IDs reales de MONITOR#1/2/3 en ThingsBoard | ⏳ **PENDIENTE** — se registran desde Administración → Dispositivos |
| Frecuencias de MONITOR#2 y MONITOR#3 | ⏳ **PENDIENTE** de verificar en firmware |

## Inicio rápido

Requisitos: Node.js 22, npm 10. Para despliegue: Firebase CLI (`npm i -g firebase-tools`) y un proyecto Firebase con plan **Blaze** (Cloud Functions, Secret Manager y Cloud Scheduler lo requieren).

```bash
npm run install:all          # dependencias de raíz, functions y frontend

# Ver la plataforma sin Firebase ni ThingsBoard (datos simulados)
npm run dev:demo             # http://localhost:5173 → elegir un nivel de acceso

# Pruebas
npm test                     # backend (Vitest + Supertest) y frontend (Vitest + Testing Library)
npm --prefix functions run test:emulators   # integración con emuladores de Firebase (requiere Java)
```

Modo LIVE local con emuladores, configuración y despliegue: ver **[docs/configuration.md](docs/configuration.md)** y **[docs/deployment.md](docs/deployment.md)**.

## Documentación

- [docs/architecture.md](docs/architecture.md) — arquitectura técnica, modelo de datos, seguridad y decisiones.
- [docs/access-levels.md](docs/access-levels.md) — módulo de usuarios y acceso por niveles.
- [docs/configuration.md](docs/configuration.md) — variables de entorno, secretos, emuladores, registro de dispositivos.
- [docs/deployment.md](docs/deployment.md) — publicación en Firebase Hosting + Cloud Functions.
- [docs/api.md](docs/api.md) — referencia de la API REST privada.

## Estructura

```
gm-planta/
├── frontend/                 React + TypeScript + Vite + Tailwind (componentes estilo shadcn/ui)
│   └── src/{components,pages,services,contexts,hooks,config,utils,styles,test}
├── functions/                Backend Node.js + TypeScript + Express (Cloud Functions 2.ª gen.)
│   ├── src/shared/           ★ Fuente única de roles/permisos, tipos y utilidades (también la usa el frontend)
│   ├── src/{routes,middleware,services,repositories,validators,scheduled,config}
│   └── test/                 Pruebas unitarias, de API y de integración (emuladores)
├── scripts/seed.ts           Alta inicial: organización, instalación, MONITOR#1-3 pendientes y superadmin
├── firebase.json             Hosting (SPA + rewrite /api/** → función `api`), Functions, Firestore
├── firestore.rules           Acceso directo de clientes denegado (todo pasa por el backend)
├── firestore.indexes.json
└── docs/
```

## Seguridad (resumen)

- La API key de ThingsBoard vive **solo** en Secret Manager (`THINGSBOARD_API_KEY`). Nunca en el frontend, Firestore, logs ni respuestas.
- El navegador nunca consulta ThingsBoard; el backend verifica el ID token de Firebase y los permisos en **cada** solicitud.
- Conocer el ID de un dispositivo no da acceso: sin autorización la API responde 404.
- Firestore niega todo acceso directo desde clientes; CORS restringido, rate limiting, validación de entradas, auditoría.

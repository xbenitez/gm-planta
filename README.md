# GM_PLANTA

**Plataforma Inteligente de Monitoreo Industrial** — *Inteligencia y Monitoreo Industrial en Tiempo Real*

Portal web privado y multiempresa para supervisar dispositivos IoT (ESP8266 + sensores MQ) que envían sus mediciones directamente a la plataforma. Cada cliente ve solo sus instalaciones, según su nivel de acceso.

> «Tiempo real» significa acceso a la información más reciente disponible. La plataforma respeta y muestra la frecuencia efectiva con la que transmite cada dispositivo.
>
> GM_PLANTA **no sustituye** sistemas certificados de detección de gases ni dispositivos de seguridad industrial.

```
ESP8266 + sensores ──HTTPS (token del dispositivo)──▶ Firebase (Auth + Firestore, plan gratuito)
                                                          ▲  reglas de seguridad por niveles
                                                          │  tiempo real
                                          Plataforma web React (Firebase Hosting / GitHub Pages)
```

Sin ThingsBoard, sin servidores y sin costo: los equipos escriben directo en Firestore con un **token generado por la plataforma**,
y las reglas de Firestore deciden qué puede ver o hacer cada usuario y cada dispositivo.

## Estado actual

| Área | Estado |
|---|---|
| Plataforma React + TS + Vite + Tailwind (oscura, responsive, español) | ✅ |
| Dispositivos: alta por **ID**, **token generado por la plataforma**, revocación, variables y widgets configurables | ✅ |
| Dashboards tipo ThingsBoard: indicadores (gauge), valores, gráficas, estado en línea, atributos, tiempo real | ✅ |
| Históricos con agregación, estadísticas y exportación CSV; reportes PDF | ✅ |
| Usuarios y acceso por niveles (Superadmin, Admin. de cliente, Operador, Visualizador) aplicados en reglas de Firestore | ✅ probado con emulador |
| Firmware nuevo MONITOR#1/2/3 (HTTPS directo a Firebase, cola sin red) | ✅ protocolo probado con emulador · ⏳ **pendiente de probar en los equipos** |
| Alertas por umbral con persistencia y por ausencia de datos (GitHub Actions cada 15 min) | ✅ probado con emulador |
| Modo DEMO con datos simulados claramente identificados | ✅ |
| Notificaciones por correo | 🟡 Falta elegir proveedor (no se simulan envíos) |
| Calibración ppm | 🟡 Lecturas sin calibrar; MONITOR#3 envía estimaciones históricas marcadas como tales |

## Inicio rápido

```bash
npm run install:all
npm run dev:demo        # http://localhost:5173 (datos simulados)
npm test                # pruebas unitarias
npm run test:rules      # reglas de seguridad + protocolo del firmware con emuladores (requiere Java)
```

Puesta en marcha real: **[docs/deployment.md](docs/deployment.md)**. Firmware: **[firmware/README.md](firmware/README.md)**.

## Documentación

- [docs/architecture.md](docs/architecture.md) — arquitectura, modelo de datos, seguridad y límites del plan gratuito.
- [docs/access-levels.md](docs/access-levels.md) — usuarios y acceso por niveles.
- [docs/deployment.md](docs/deployment.md) — Firebase, GitHub (secretos, Pages, inicialización) y conexión de equipos.
- [firmware/README.md](firmware/README.md) — firmware ESP8266.

## Estructura

```
gm-planta/
├── frontend/          React + TypeScript + Vite + Tailwind (modo LIVE con Firebase y modo DEMO)
├── firmware/          Sketches ESP8266 (MONITOR1/2/3) + librería común gm_planta_cloud.h
├── shared/            Roles/permisos, tipos, catálogo de monitores, utilidades de telemetría e ingesta
├── tools/             Alertas programadas, alta inicial y pruebas de reglas (Admin SDK, emuladores)
├── firestore.rules    Autorización de toda la plataforma
├── firestore.indexes.json
└── .github/workflows/ CI, GitHub Pages, despliegue Firebase, alertas, inicialización
```

## Seguridad (resumen)

- Cada dispositivo tiene su propio token; solo puede añadir lecturas a **su** historial. Revocar o regenerar el token lo invalida al instante.
- Cada usuario solo ve las organizaciones e instalaciones de su membresía; las reglas de Firestore lo aplican en cada lectura.
- Credenciales fuera del repositorio: `secrets.h` del firmware (ignorado por git) y secretos de GitHub para la cuenta de servicio.
- GM_PLANTA **no sustituye** sistemas certificados de detección de gases.

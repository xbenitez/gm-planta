# Usuarios y acceso por niveles

GM_PLANTA usa **niveles jerárquicos**. La definición única está en [`functions/src/shared/roles.ts`](../functions/src/shared/roles.ts) y la usan tanto el backend (cada endpoint) como el frontend (menú, rutas y botones).

## Niveles

| Nivel | Valor | Alcance | Resumen |
|---|---|---|---|
| **Superadministrador** (`SUPERADMIN`) | 100 | Global | Gestiona clientes, instalaciones, dispositivos, integraciones y usuarios de todas las organizaciones. |
| **Administrador de cliente** (`ADMIN_CLIENTE`) | 50 | Su organización | Gestiona usuarios de nivel inferior, reglas de alerta y reportes. Sin acceso a credenciales ni integraciones. |
| **Operador** (`OPERADOR`) | 30 | Su organización | Consulta datos, confirma alertas y genera reportes. |
| **Visualizador** (`VISUALIZADOR`) | 10 | Su organización | Consulta información, históricos y reportes autorizados. |

## Matriz de permisos

| Permiso | Superadmin | Admin. cliente | Operador | Visualizador |
|---|:-:|:-:|:-:|:-:|
| Ver dashboard, monitores, históricos, alertas, reportes, instalaciones | ✔ | ✔ | ✔ | ✔ |
| Exportar datos CSV | ✔ | ✔ | ✔ | ✔ |
| Confirmar alertas | ✔ | ✔ | ✔ | — |
| Generar reportes | ✔ | ✔ | ✔ | — |
| Configurar reglas de alerta | ✔ | ✔ | — | — |
| Ver / gestionar usuarios y niveles | ✔ | ✔ (solo inferiores) | — | — |
| Ver auditoría | ✔ | ✔ | — | — |
| Gestionar instalaciones, dispositivos, clientes, integración ThingsBoard | ✔ | — | — | — |

El módulo **Administración → Niveles de acceso** muestra esta matriz generada desde el código.

## Reglas de la jerarquía

1. Solo se pueden **asignar niveles estrictamente inferiores** al propio (un Admin. de cliente asigna Operador o Visualizador).
2. Solo se puede **modificar, desactivar o retirar** a usuarios cuyo nivel sea inferior al propio en cada organización compartida.
3. Nadie puede cambiar **su propio nivel** ni desactivarse a sí mismo.
4. Solo un Superadministrador crea o concede el nivel Superadministrador.
5. Un usuario puede pertenecer a **varias organizaciones** con niveles distintos (`memberships`).
6. Una membresía puede limitarse a **instalaciones específicas** (`installationIds`); `null` = todas.
7. Desactivar un usuario lo deshabilita en Firebase Auth y **revoca sus sesiones**; el backend lo rechaza en la siguiente solicitud.
8. Toda acción queda en `auditLogs`.

## Control de acceso aplicado en tres capas

| Capa | Mecanismo |
|---|---|
| Menú lateral | `NAV_ITEMS[].anyOf` (frontend/src/config/navigation.ts) — solo muestra módulos permitidos |
| Rutas | `<RequirePermission anyOf=[…]>` — muestra "Sin permisos" si se accede por URL |
| API (decisión real) | `requirePermission()` + comprobación por organización/instalación/dispositivo en cada controlador |

## Alta de usuarios

Desde **Administración → Usuarios → Nuevo usuario** (correo, nombre, organización, nivel, instalaciones). El backend crea la cuenta en Firebase Auth y devuelve un **enlace para definir la contraseña** que el administrador comparte de forma segura (mientras no haya proveedor de correo configurado, no se envía automáticamente).

El primer Superadministrador se crea con el seed: `npm run seed -- --project <id> --superadmin-email <correo>`.

## Agregar un nivel nuevo

Añadirlo a `ROLES` y `ROLE_DEFINITIONS` en `roles.ts` con su `level` y lista de permisos. Menú, rutas, matriz y API lo respetan automáticamente. Agregar pruebas en `functions/test/shared.test.ts`.

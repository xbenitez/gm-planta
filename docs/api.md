# API REST privada de GM_PLANTA

Base: `/api` (mismo dominio que el frontend). Todas las rutas salvo `/health` exigen `Authorization: Bearer <Firebase ID token>`.
Errores: `{"error": {"code": "…", "message": "…"}}` con mensajes en español y sin secretos.

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/health` | público | Estado del servicio |
| GET | `/me` | autenticado | Perfil, membresías y permisos efectivos |
| GET | `/roles` | autenticado | Niveles, permisos y niveles asignables por el usuario |
| GET | `/organizations` | installations:view | Organizaciones autorizadas |
| GET | `/installations` | installations:view | Instalaciones autorizadas |
| GET | `/installations/:id` | installations:view | Detalle |
| GET | `/installations/:id/overview` | dashboard:view | KPIs + estado y últimos valores de cada dispositivo |
| GET | `/devices` | devices:view | Dispositivos autorizados con sensores |
| GET | `/devices/:id` | devices:view | Detalle |
| GET | `/devices/:id/keys` | devices:view | Variables configuradas (+ descubiertas en ThingsBoard si devices:manage) |
| GET | `/devices/:id/latest` | devices:view | Últimos valores y estado de actualización |
| GET | `/devices/:id/history?keys&startTs&endTs&agg&interval&limit[&format=csv]` | history:view (CSV: history:export) | Históricos + estadísticas |
| GET | `/alerts?status&deviceId&limit` | alerts:view | Eventos de alerta |
| POST | `/alerts/:id/acknowledge` | alerts:acknowledge | Confirmar lectura |
| GET | `/alert-rules` | alerts:view | Reglas |
| GET | `/reports` | reports:view | Reportes generados |
| POST | `/reports/generate[?format=csv]` | reports:generate | Generar reporte `{installationId, deviceId?, periodStart, periodEnd}` |
| POST | `/admin/clients` | SUPERADMIN | Crear cliente |
| PATCH | `/admin/clients/:id` | SUPERADMIN | Editar cliente |
| POST | `/admin/installations` | installations:manage | Crear instalación |
| GET | `/admin/thingsboard/devices/:tbId/keys` | devices:manage | Descubrir claves de un ID de ThingsBoard |
| POST | `/admin/devices` | devices:manage | Registrar dispositivo |
| PATCH | `/admin/devices/:id` | devices:manage | Vincular / configurar dispositivo y sensores |
| POST | `/admin/alert-rules` | alerts:configure | Crear regla |
| PATCH | `/admin/alert-rules/:id` | alerts:configure | Editar regla |
| GET | `/admin/users?organizationId` | users:view | Usuarios y sus niveles |
| POST | `/admin/users` | users:manage | Crear usuario con nivel |
| PATCH | `/admin/users/:uid` | users:manage | Nombre / activar / desactivar |
| PUT | `/admin/users/:uid/memberships/:orgId` | users:manage | Asignar o cambiar nivel e instalaciones |
| DELETE | `/admin/users/:uid/memberships/:orgId` | users:manage | Retirar acceso a una organización |
| PUT | `/admin/users/:uid/superadmin` | SUPERADMIN | Conceder/retirar nivel global |
| GET | `/admin/audit` | audit:view | Registros de auditoría |

Además del permiso, cada ruta comprueba organización, instalación y dispositivo del recurso. Sin acceso → 404.

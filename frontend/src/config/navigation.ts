/**
 * Navegación por niveles: cada módulo declara el permiso requerido.
 * El menú y las rutas se filtran con el mismo permiso que valida el backend.
 */
import { Bell, Building2, FileBarChart, Gauge, LayoutDashboard, LineChart, Settings, ShieldCheck } from 'lucide-react';
import type { Permission } from '@shared/roles';

export interface NavItem {
  to: string;
  label: string;
  icon: typeof Gauge;
  /** Se muestra si el usuario tiene AL MENOS uno de estos permisos. */
  anyOf: Permission[];
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, anyOf: ['dashboard:view'] },
  { to: '/monitores', label: 'Monitores', icon: Gauge, anyOf: ['devices:view'] },
  { to: '/historicos', label: 'Históricos', icon: LineChart, anyOf: ['history:view'] },
  { to: '/alertas', label: 'Alertas', icon: Bell, anyOf: ['alerts:view'] },
  { to: '/reportes', label: 'Reportes', icon: FileBarChart, anyOf: ['reports:view'] },
  { to: '/instalaciones', label: 'Instalaciones', icon: Building2, anyOf: ['installations:view'] },
  { to: '/administracion', label: 'Administración', icon: ShieldCheck, anyOf: ['users:view', 'devices:manage', 'clients:manage', 'alerts:configure', 'audit:view'] },
  { to: '/configuracion', label: 'Configuración', icon: Settings, anyOf: ['settings:view'] },
];

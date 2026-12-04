import type { ReactNode } from 'react';
import type { Permission } from '@shared/roles';
import { useAuth } from '@/contexts/AuthContext';
import { NoPermissionState } from '@/components/common/States';

/** Guarda de ruta/elemento por nivel. Solo controla la interfaz: el backend valida de nuevo. */
export function RequirePermission({ anyOf, children, fallback }: { anyOf: Permission[]; children: ReactNode; fallback?: ReactNode }) {
  const { has } = useAuth();
  if (!anyOf.some(has)) return <>{fallback ?? <NoPermissionState />}</>;
  return <>{children}</>;
}

export function Can({ permission, children }: { permission: Permission; children: ReactNode }) {
  const { has } = useAuth();
  return has(permission) ? <>{children}</> : null;
}

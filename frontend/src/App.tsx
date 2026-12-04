import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { Permission } from '@shared/roles';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { InstallationProvider } from '@/contexts/InstallationContext';
import { RefreshProvider } from '@/contexts/RefreshContext';
import { AppLayout } from '@/components/layout/AppLayout';
import { RequirePermission } from '@/components/layout/RequirePermission';
import { ErrorState, LoadingState } from '@/components/common/States';
import { LoginPage } from '@/pages/Login/LoginPage';
import { DashboardPage } from '@/pages/Dashboard/DashboardPage';
import { DevicesPage } from '@/pages/Devices/DevicesPage';
import { DeviceDetailPage } from '@/pages/Devices/DeviceDetailPage';
import { HistoryPage } from '@/pages/History/HistoryPage';
import { AlertsPage } from '@/pages/Alerts/AlertsPage';
import { ReportsPage } from '@/pages/Reports/ReportsPage';
import { InstallationsPage } from '@/pages/Installations/InstallationsPage';
import { AdminPage } from '@/pages/Admin/AdminPage';
import { SettingsPage } from '@/pages/Settings/SettingsPage';
import { NAV_ITEMS } from '@/config/navigation';
import { Button } from '@/components/ui/button';
import type { GmApi } from '@/services/api/types';

const guard = (anyOf: Permission[], el: ReactNode) => <RequirePermission anyOf={anyOf}>{el}</RequirePermission>;

/** Primera ruta permitida para el nivel del usuario (si no tiene dashboard). */
function HomeRoute() {
  const { has } = useAuth();
  if (has('dashboard:view')) return <DashboardPage />;
  const first = NAV_ITEMS.find((i) => i.anyOf.some(has));
  return first ? <Navigate to={first.to} replace /> : <ErrorState error="Su usuario no tiene módulos habilitados." />;
}

function Gate() {
  const { status, error, logout } = useAuth();
  if (status === 'loading') return <LoadingState label="Verificando sesión…" className="min-h-screen" />;
  if (status === 'anonymous') return <LoginPage />;
  if (status === 'error')
    return (
      <div className="mx-auto max-w-md p-8">
        <ErrorState error={error ?? 'No fue posible cargar su perfil.'} />
        <Button className="mt-4 w-full" variant="secondary" onClick={() => void logout()}>Cerrar sesión</Button>
      </div>
    );
  return (
    <InstallationProvider>
      <RefreshProvider>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<HomeRoute />} />
            <Route path="monitores" element={guard(['devices:view'], <DevicesPage />)} />
            <Route path="monitores/:deviceId" element={guard(['devices:view'], <DeviceDetailPage />)} />
            <Route path="historicos" element={guard(['history:view'], <HistoryPage />)} />
            <Route path="alertas" element={guard(['alerts:view'], <AlertsPage />)} />
            <Route path="reportes" element={guard(['reports:view'], <ReportsPage />)} />
            <Route path="instalaciones" element={guard(['installations:view'], <InstallationsPage />)} />
            <Route path="administracion" element={guard(NAV_ITEMS.find((n) => n.to === '/administracion')!.anyOf, <AdminPage />)} />
            <Route path="configuracion" element={guard(['settings:view'], <SettingsPage />)} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </RefreshProvider>
    </InstallationProvider>
  );
}

export default function App({ api }: { api?: GmApi }) {
  return (
    <AuthProvider apiOverride={api}>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || undefined}>
        <Gate />
      </BrowserRouter>
    </AuthProvider>
  );
}

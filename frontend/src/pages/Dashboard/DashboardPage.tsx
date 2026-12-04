import { Activity, AlertTriangle, Clock, Cpu } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useInstallations } from '@/contexts/InstallationContext';
import { useRefresh } from '@/contexts/RefreshContext';
import { useAsync } from '@/hooks/useAsync';
import { KpiCard } from '@/components/dashboard/KpiCard';
import { DeviceCard } from '@/components/devices/DeviceCard';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States';
import { SafetyDisclaimer } from '@/components/common/Disclaimer';
import { formatDateTime, formatRelative } from '@/utils/format';
import { REFRESH_INTERVAL_MS } from '@/config/app';

export function DashboardPage() {
  const { api } = useAuth();
  const { selected, loading: instLoading, error: instError, installations } = useInstallations();
  const { signal } = useRefresh();
  const ov = useAsync(() => api.getInstallationOverview(selected!.id), [api, selected?.id, signal], { poll: true, enabled: !!selected });

  if (instLoading) return <LoadingState />;
  if (instError) return <ErrorState error={instError} />;
  if (!installations.length) return <EmptyState title="Sin instalaciones asignadas">Su usuario aún no tiene instalaciones autorizadas.</EmptyState>;

  const k = ov.data?.kpis;
  return (
    <div>
      <PageHeader
        title={selected?.name ?? 'Dashboard'}
        description={selected?.location || 'Vista general de dispositivos, mediciones y alertas.'}
        actions={
          <span className="text-xs text-muted">
            {ov.refreshing ? 'Actualizando…' : ov.lastFetchedAt ? `Consultado ${formatRelative(ov.lastFetchedAt)}` : ''} · refresco del portal cada {REFRESH_INTERVAL_MS / 1000} s
          </span>
        }
      />
      {ov.loading && !ov.data && <LoadingState label="Consultando dispositivos…" />}
      {ov.error && !ov.data && <ErrorState error={ov.error} onRetry={ov.reload} />}
      {ov.data && k && (
        <>
          {ov.error && <p className="mb-3 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">Último refresco fallido: {ov.error.message}. Se muestran los datos consultados anteriormente.</p>}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <KpiCard icon={<Cpu className="size-5" />} label="Dispositivos registrados" value={k.registeredDevices} hint="Asociados a esta instalación" />
            <KpiCard
              icon={<Activity className="size-5" />}
              tone={k.devicesWithRecentData === k.registeredDevices && k.registeredDevices > 0 ? 'ok' : 'warn'}
              label="Con datos recientes"
              value={`${k.devicesWithRecentData}/${k.registeredDevices}`}
              hint="Dentro de su ventana de reporte (no implica conexión MQTT)"
            />
            <KpiCard icon={<AlertTriangle className="size-5" />} tone={k.activeAlerts ? 'danger' : 'ok'} label="Alertas activas" value={k.activeAlerts} hint="Eventos abiertos o confirmados" />
            <KpiCard icon={<Clock className="size-5" />} label="Última actualización" value={<span className="block text-base leading-snug sm:text-lg">{formatDateTime(k.lastUpdateTs)}</span>} hint={k.lastUpdateTs ? `Dato más reciente · ${formatRelative(k.lastUpdateTs)}` : 'Sin mediciones'} />
          </div>
          <h2 className="mb-3 mt-8 text-sm font-medium uppercase tracking-wide text-muted">Monitores</h2>
          {ov.data.devices.length === 0 ? (
            <EmptyState title="Sin dispositivos">Esta instalación aún no tiene dispositivos registrados.</EmptyState>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {ov.data.devices.map((d) => (
                <DeviceCard key={d.device.id} overview={d} />
              ))}
            </div>
          )}
          <div className="mt-8">
            <SafetyDisclaimer />
          </div>
        </>
      )}
    </div>
  );
}

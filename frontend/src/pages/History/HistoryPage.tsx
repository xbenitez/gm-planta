import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useInstallations } from '@/contexts/InstallationContext';
import { useAsync } from '@/hooks/useAsync';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States';
import { HistoryPanel } from '@/components/devices/HistoryPanel';
import { Label, Select } from '@/components/ui/input';

export function HistoryPage() {
  const { api } = useAuth();
  const { installations, selectedId, select } = useInstallations();
  const devices = useAsync(() => api.listDevices(), [api]);
  const list = (devices.data ?? []).filter((d) => d.installationId === selectedId);
  const [deviceId, setDeviceId] = useState<string>('');
  useEffect(() => {
    if (!list.some((d) => d.id === deviceId)) setDeviceId(list[0]?.id ?? '');
  }, [selectedId, devices.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const device = list.find((d) => d.id === deviceId);

  return (
    <div className="space-y-6">
      <PageHeader title="Históricos" description="Análisis de series temporales por instalación, dispositivo y variable." />
      <div className="flex flex-wrap gap-3">
        <div className="w-full sm:w-64">
          <Label htmlFor="h-inst">Instalación</Label>
          <Select id="h-inst" value={selectedId ?? ''} onChange={(e) => select(e.target.value)}>
            {installations.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-full sm:w-64">
          <Label htmlFor="h-dev">Dispositivo</Label>
          <Select id="h-dev" value={deviceId} onChange={(e) => setDeviceId(e.target.value)} disabled={!list.length}>
            {list.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </div>
      </div>
      {devices.loading && <LoadingState />}
      {devices.error && <ErrorState error={devices.error} onRetry={devices.reload} />}
      {devices.data && !list.length && <EmptyState title="Sin dispositivos en esta instalación" />}
      {device && <HistoryPanel device={device} />}
    </div>
  );
}

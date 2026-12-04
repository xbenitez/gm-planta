import { Building2, MapPin } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useInstallations } from '@/contexts/InstallationContext';
import { useAsync } from '@/hooks/useAsync';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export function InstallationsPage() {
  const { api } = useAuth();
  const { installations, loading, error, select, selectedId } = useInstallations();
  const devices = useAsync(() => api.listDevices(), [api]);
  const orgs = useAsync(() => api.listOrganizations(), [api]);
  const nav = useNavigate();
  if (loading) return <LoadingState />;
  if (error) return <ErrorState error={error} />;
  return (
    <div>
      <PageHeader title="Instalaciones" description="Organización de los dispositivos por ubicación o planta." />
      {installations.length === 0 && <EmptyState title="Sin instalaciones autorizadas" />}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {installations.map((i) => {
          const devs = (devices.data ?? []).filter((d) => d.installationId === i.id);
          return (
            <Card key={i.id} className="flex flex-col p-5">
              <div className="flex items-start gap-3">
                <div className="rounded-lg bg-primary/10 p-2.5 text-primary"><Building2 className="size-5" /></div>
                <div className="min-w-0">
                  <h3 className="font-semibold">{i.name}</h3>
                  <p className="text-xs text-muted">{orgs.data?.find((o) => o.id === i.organizationId)?.name ?? ''}</p>
                  {i.location && <p className="mt-1 flex items-center gap-1 text-xs text-muted"><MapPin className="size-3" /> {i.location}</p>}
                </div>
              </div>
              {i.description && <p className="mt-3 text-sm text-muted">{i.description}</p>}
              <div className="mt-4 flex flex-wrap gap-1.5">
                {devs.map((d) => <span key={d.id} className="rounded bg-surface-2 px-2 py-0.5 font-mono text-xs">{d.name}</span>)}
                {devices.data && devs.length === 0 && <span className="text-xs text-muted">Sin dispositivos</span>}
              </div>
              <div className="mt-auto pt-4">
                <Button size="sm" variant={selectedId === i.id ? 'secondary' : 'default'} onClick={() => { select(i.id); nav('/'); }}>
                  {selectedId === i.id ? 'Instalación seleccionada' : 'Ver en dashboard'}
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

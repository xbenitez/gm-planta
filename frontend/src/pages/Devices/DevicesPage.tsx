import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useRefresh } from '@/contexts/RefreshContext';
import { useAsync } from '@/hooks/useAsync';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';

const STATUS_LABEL = { VINCULADO: ['ok', 'Vinculado'], PENDIENTE_VINCULACION: ['warn', 'Pendiente de vinculación'], INACTIVO: ['muted', 'Inactivo'] } as const;

export function DevicesPage() {
  const { api } = useAuth();
  const { signal } = useRefresh();
  const q = useAsync(() => api.listDevices(), [api, signal]);
  return (
    <div>
      <PageHeader title="Monitores" description="Dispositivos IoT autorizados para su usuario, con sus variables y mediciones." />
      {q.loading && <LoadingState />}
      {q.error && <ErrorState error={q.error} onRetry={q.reload} />}
      {q.data && q.data.length === 0 && <EmptyState title="Sin dispositivos autorizados" />}
      {q.data && q.data.length > 0 && (
        <Card>
          <Table>
            <THead>
              <tr>
                <TH>Dispositivo</TH>
                <TH>Instalación</TH>
                <TH>Variables</TH>
                <TH>Frecuencia esperada</TH>
                <TH>Vinculación</TH>
                <TH />
              </tr>
            </THead>
            <TBody>
              {q.data.map((d) => {
                const [variant, label] = STATUS_LABEL[d.status];
                return (
                  <TR key={d.id}>
                    <TD>
                      <div className="font-mono font-semibold">{d.name}</div>
                      <div className="text-xs text-muted">{d.description}</div>
                    </TD>
                    <TD className="text-muted">{d.installationName}</TD>
                    <TD className="text-muted">{d.sensors.length ? d.sensors.map((s) => s.name).join(', ') : 'Sin configurar'}</TD>
                    <TD className="text-muted">{d.expectedReportIntervalMinutes ? `${d.expectedReportIntervalMinutes} min` : 'Pendiente de verificar'}</TD>
                    <TD>
                      <Badge variant={variant}>{label}</Badge>
                    </TD>
                    <TD className="text-right">
                      <Link to={`/monitores/${d.id}`} className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                        Abrir <ArrowRight className="size-3.5" />
                      </Link>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </Card>
      )}
    </div>
  );
}

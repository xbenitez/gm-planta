import { AlertTriangle, CheckCircle2, CircleDashed, CircleHelp, Clock, Settings2, XCircle } from 'lucide-react';
import type { FreshnessStatus, CalibrationStatus, AlertSeverity } from '@shared/types';
import { Badge } from '@/components/ui/badge';

export const FRESHNESS_INFO: Record<FreshnessStatus, { label: string; variant: 'ok' | 'warn' | 'danger' | 'muted' | 'default'; Icon: typeof Clock; help: string }> = {
  RECIENTE: { label: 'En línea', variant: 'ok', Icon: CheckCircle2, help: 'Hay una medición dentro de la ventana esperada de reporte.' },
  ATRASADO: { label: 'Sin conexión reciente', variant: 'warn', Icon: Clock, help: 'La última medición supera la ventana esperada (intervalo × factor).' },
  SIN_MEDICIONES: { label: 'Sin mediciones', variant: 'muted', Icon: CircleDashed, help: 'No existen mediciones para las variables configuradas.' },
  ERROR_CONSULTA: { label: 'Error de consulta', variant: 'danger', Icon: XCircle, help: 'No fue posible consultar la telemetría.' },
  DESCONOCIDO: { label: 'Estado desconocido', variant: 'muted', Icon: CircleHelp, help: 'La frecuencia esperada de reporte aún no está configurada.' },
  NO_CONFIGURADO: { label: 'Sin credencial', variant: 'default', Icon: Settings2, help: 'Dispositivo sin credencial: genere su token en Administración → Dispositivos.' },
};

export function FreshnessBadge({ status }: { status: FreshnessStatus }) {
  const i = FRESHNESS_INFO[status];
  return (
    <Badge variant={i.variant} title={i.help}>
      <i.Icon className="size-3.5" aria-hidden />
      {i.label}
    </Badge>
  );
}

export function CalibrationBadge({ status }: { status: CalibrationStatus }) {
  if (status === 'CALIBRADO') return <Badge variant="ok">Calibrado</Badge>;
  if (status === 'NO_APLICA') return <Badge variant="muted">Calibración N/A</Badge>;
  return (
    <Badge variant="warn" title="Lectura sin calibración documentada: no representa una concentración física validada.">
      <AlertTriangle className="size-3.5" aria-hidden />
      Sin calibrar
    </Badge>
  );
}

export function SeverityBadge({ severity }: { severity: AlertSeverity }) {
  const map = { INFO: ['muted', 'Informativa'], ADVERTENCIA: ['warn', 'Advertencia'], CRITICA: ['danger', 'Crítica'] } as const;
  const [variant, label] = map[severity];
  return <Badge variant={variant}>{label}</Badge>;
}

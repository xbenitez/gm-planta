import { FileDown, FileText, Play } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useInstallations } from '@/contexts/InstallationContext';
import { useRefresh } from '@/contexts/RefreshContext';
import { useAsync } from '@/hooks/useAsync';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States';
import { CalibrationBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label, Select } from '@/components/ui/input';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { TimeRangePicker, presetRange, type TimeRange } from '@/components/devices/TimeRangePicker';
import type { GenerateReportResult } from '@/services/api/types';
import { toCsv } from '@shared/telemetry';
import { formatDateTime, formatValue } from '@/utils/format';
import { downloadReportPdf } from '@/utils/pdfReport';

export function ReportsPage() {
  const { api, has, mode } = useAuth();
  const { installations, selectedId, select } = useInstallations();
  const { signal } = useRefresh();
  const devices = useAsync(() => api.listDevices(), [api]);
  const history = useAsync(() => api.listReports(), [api, signal]);
  const [deviceId, setDeviceId] = useState('');
  const [range, setRange] = useState<TimeRange>(() => presetRange('7d'));
  const [result, setResult] = useState<GenerateReportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const list = (devices.data ?? []).filter((d) => d.installationId === selectedId);

  const generate = async () => {
    if (!selectedId) return;
    setBusy(true);
    setErr(null);
    try {
      const r = range.preset === 'custom' ? range : presetRange(range.preset);
      setResult(await api.generateReport({ installationId: selectedId, deviceId: deviceId || undefined, periodStart: r.startTs, periodEnd: r.endTs }));
      history.reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const downloadCsv = () => {
    if (!result) return;
    const csv = (mode === 'demo' ? '# MODO DEMOSTRACIÓN — DATOS SIMULADOS\n' : '') + toCsv(
      result.report.summary.map((s) => ({
        dispositivo: s.deviceName, variable: s.key, etiqueta: s.label, unidad: s.unit, calibracion: s.calibrationStatus, muestras: s.stats.count,
        ultimo: s.stats.last, ultimo_utc: s.stats.lastTs ? new Date(s.stats.lastTs).toISOString() : null, minimo: s.stats.min, maximo: s.stats.max,
        promedio: s.stats.avg === null ? null : Number(s.stats.avg.toFixed(4)),
      })),
      ['dispositivo', 'variable', 'etiqueta', 'unidad', 'calibracion', 'muestras', 'ultimo', 'ultimo_utc', 'minimo', 'maximo', 'promedio'],
    );
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `reporte_${result.report.id}${mode === 'demo' ? '_DEMO' : ''}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Reportes" description="Resumen estadístico de mediciones y alertas por período, exportable en CSV y PDF." />
      {has('reports:generate') ? (
        <Card>
          <CardHeader>
            <CardTitle>Generar reporte</CardTitle>
            <CardDescription>Los cálculos usan exclusivamente las mediciones disponibles en el período.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-3">
              <div className="w-full sm:w-64">
                <Label htmlFor="rep-inst">Instalación</Label>
                <Select id="rep-inst" value={selectedId ?? ''} onChange={(e) => select(e.target.value)}>
                  {installations.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                </Select>
              </div>
              <div className="w-full sm:w-64">
                <Label htmlFor="rep-dev">Dispositivo</Label>
                <Select id="rep-dev" value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
                  <option value="">Todos los dispositivos</option>
                  {list.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </div>
            </div>
            <TimeRangePicker value={range} onChange={setRange} />
            <Button onClick={generate} disabled={busy || !selectedId}><Play /> {busy ? 'Generando…' : 'Generar reporte'}</Button>
            {err && <ErrorState error={err} />}
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm text-muted">Su nivel de acceso permite consultar reportes, pero no generarlos.</p>
      )}

      {result && (
        <Card className="gm-fade-in">
          <CardHeader>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <CardTitle>{result.organizationName} · {result.installationName}</CardTitle>
                <CardDescription>
                  {formatDateTime(result.report.periodStart)} — {formatDateTime(result.report.periodEnd)} · {result.alerts.length} alerta(s) en el período
                </CardDescription>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={downloadCsv}><FileDown /> CSV</Button>
                <Button variant="secondary" size="sm" onClick={() => void downloadReportPdf(result, { demo: mode === 'demo' })}><FileText /> PDF</Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {result.report.summary.length === 0 ? (
              <EmptyState title="Sin variables con datos" />
            ) : (
              <Table>
                <THead><tr><TH>Dispositivo</TH><TH>Variable</TH><TH className="text-right">Último</TH><TH className="text-right">Mín</TH><TH className="text-right">Máx</TH><TH className="text-right">Promedio</TH><TH className="text-right">Muestras</TH><TH>Calibración</TH></tr></THead>
                <TBody>
                  {result.report.summary.map((s) => (
                    <TR key={s.deviceId + s.key}>
                      <TD className="font-mono text-xs">{s.deviceName}</TD>
                      <TD>{s.label}<div className="text-xs text-muted">{s.key}</div>{s.stats.insufficient && <div className="text-xs text-warn">Muestras insuficientes</div>}</TD>
                      <TD className="tabular text-right">{formatValue(s.stats.last, 3)} {s.unit}</TD>
                      <TD className="tabular text-right">{formatValue(s.stats.min, 3)}</TD>
                      <TD className="tabular text-right">{formatValue(s.stats.max, 3)}</TD>
                      <TD className="tabular text-right">{formatValue(s.stats.avg, 3)}</TD>
                      <TD className="tabular text-right">{s.stats.count}</TD>
                      <TD><CalibrationBadge status={s.calibrationStatus} /></TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
            {result.errors.length > 0 && (
              <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-muted">{result.errors.map((e) => <li key={e}>{e}</li>)}</ul>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle>Reportes generados</CardTitle><CardDescription>Historial de reportes generados desde esta pantalla. Puede volver a descargarlos en CSV o PDF desde el resultado.</CardDescription></CardHeader>
        <CardContent>
          {history.loading && <LoadingState />}
          {history.error && <ErrorState error={history.error} onRetry={history.reload} />}
          {history.data && history.data.length === 0 && <EmptyState title="Aún no hay reportes" />}
          {history.data && history.data.length > 0 && (
            <Table>
              <THead><tr><TH>Generado</TH><TH>Instalación</TH><TH>Período</TH><TH>Variables</TH><TH>Estado</TH></tr></THead>
              <TBody>
                {history.data.map((r) => (
                  <TR key={r.id}>
                    <TD className="text-xs">{formatDateTime(r.generatedAt)}</TD>
                    <TD className="text-xs">{installations.find((i) => i.id === r.installationId)?.name ?? r.installationId}</TD>
                    <TD className="text-xs">{formatDateTime(r.periodStart)} — {formatDateTime(r.periodEnd)}</TD>
                    <TD className="text-xs">{r.summary.length}</TD>
                    <TD className="text-xs">{r.status === 'GENERADO' ? 'Generado' : 'Con errores'}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

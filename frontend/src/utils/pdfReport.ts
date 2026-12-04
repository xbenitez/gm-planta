/**
 * Exportación PDF del reporte (segunda etapa), generada en el navegador
 * a partir de los datos ya autorizados devueltos por el backend.
 */
import type { GenerateReportResult } from '@/services/api/types';
import { brand } from '@/config/brand';
import { formatDateTime, formatValue } from './format';

export async function downloadReportPdf(r: GenerateReportResult, opts: { demo: boolean }) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  let y = 48;
  const line = (text: string, size = 10, bold = false, color: [number, number, number] = [20, 20, 20]) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(text, W - 96) as string[];
    for (const l of lines) {
      if (y > 790) {
        doc.addPage();
        y = 48;
      }
      doc.text(l, 48, y);
      y += size * 1.35;
    }
  };

  doc.setFillColor(11, 17, 32);
  doc.rect(0, 0, W, 34, 'F');
  doc.setTextColor(0, 194, 209);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(brand.productName, 48, 22);
  doc.setTextColor(200, 210, 220);
  doc.setFontSize(9);
  doc.text(brand.tagline, W - 48, 22, { align: 'right' });
  y = 64;

  if (opts.demo) line('MODO DEMOSTRACIÓN — DATOS SIMULADOS. Este reporte no contiene mediciones reales.', 10, true, [200, 120, 0]);
  line('Reporte de monitoreo', 16, true);
  line(`Cliente: ${r.organizationName}`);
  line(`Instalación: ${r.installationName}`);
  line(`Período: ${formatDateTime(r.report.periodStart)} — ${formatDateTime(r.report.periodEnd)} (America/Guayaquil)`);
  line(`Generado: ${formatDateTime(r.report.generatedAt)}`);
  y += 8;

  line('Resumen de variables', 12, true);
  if (!r.report.summary.length) line('Sin variables con datos para el período.');
  for (const s of r.report.summary) {
    const u = s.unit ? ` ${s.unit}` : '';
    line(`${s.deviceName} · ${s.label} (${s.key})${s.calibrationStatus !== 'CALIBRADO' ? ' — lectura sin calibración' : ''}`, 10, true);
    line(
      `Mediciones: ${s.stats.count}   Último: ${formatValue(s.stats.last, 3)}${u} (${formatDateTime(s.stats.lastTs)})   Mín: ${formatValue(s.stats.min, 3)}${u}   Máx: ${formatValue(s.stats.max, 3)}${u}   Promedio: ${formatValue(s.stats.avg, 3)}${u}` +
        (s.stats.insufficient ? '   (muestras insuficientes)' : ''),
      9,
    );
    y += 4;
  }
  y += 6;
  line(`Alertas registradas en el período: ${r.alerts.length}`, 12, true);
  for (const a of r.alerts.slice(0, 50)) line(`${formatDateTime(a.createdAt)} · ${a.severity} · ${a.message}`, 9);
  if (r.errors.length) {
    y += 6;
    line('Observaciones', 12, true);
    r.errors.forEach((e) => line(`• ${e}`, 9));
  }
  y += 10;
  line('GM_PLANTA no sustituye sistemas certificados de detección de gases ni dispositivos de seguridad industrial. Las lecturas sin calibración no representan concentraciones físicas validadas.', 8, false, [110, 110, 110]);
  doc.save(`reporte_${r.installationName.replace(/[^\w-]+/g, '_')}_${new Date(r.report.periodStart).toISOString().slice(0, 10)}${opts.demo ? '_DEMO' : ''}.pdf`);
}

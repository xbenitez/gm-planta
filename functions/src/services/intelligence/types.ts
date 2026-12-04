/**
 * GM_PLANTA INTELLIGENCE — arquitectura preparada (sin proveedor de IA integrado).
 *
 * Principios:
 *  - La IA solo recibe datos verificables: estadísticas calculadas por el servidor,
 *    con período, dispositivo, variable, unidad y estado de calibración explícitos.
 *  - No se envían valores sin unidad ni se interpretan lecturas sin calibrar como
 *    concentraciones físicas.
 *  - Cada afirmación del resultado debe citar las evidencias (ids) en las que se basa.
 *  - La plataforma no sustituye sistemas certificados de detección de gases.
 *
 * Para integrar un proveedor (p. ej. un modelo de lenguaje), implementar
 * IntelligenceProvider leyendo su API key desde Secret Manager.
 */
import type { CalibrationStatus, SeriesStats } from '../../shared/types';

export type InsightKind = 'RESUMEN_OPERATIVO' | 'TENDENCIA' | 'ATIPICO' | 'COMPARACION_PERIODOS' | 'EXPLICACION_ALERTA' | 'INFORME_EJECUTIVO' | 'RECOMENDACION_INSPECCION';

export interface Evidence {
  id: string;
  deviceId: string;
  deviceName: string;
  telemetryKey: string;
  label: string;
  unit: string;
  calibrationStatus: CalibrationStatus;
  periodStart: number;
  periodEnd: number;
  stats: SeriesStats;
  /** Estadísticas del período anterior equivalente, si se solicitó comparación. */
  previous?: SeriesStats;
}

export interface IntelligenceRequest {
  organizationId: string;
  installationId: string;
  kinds: InsightKind[];
  evidence: Evidence[];
  language: 'es';
}

export interface Insight {
  kind: InsightKind;
  text: string;
  /** ids de Evidence que respaldan el texto. Un insight sin evidencias se descarta. */
  evidenceIds: string[];
  confidence: 'BAJA' | 'MEDIA' | 'ALTA';
}

export interface IntelligenceProvider {
  readonly configured: boolean;
  analyze(req: IntelligenceRequest): Promise<Insight[]>;
}

export class NotConfiguredIntelligence implements IntelligenceProvider {
  readonly configured = false;
  async analyze(): Promise<Insight[]> {
    return [];
  }
}

/** Valida que la salida de un proveedor solo cite evidencias existentes. */
export function validateInsights(insights: Insight[], evidence: Evidence[]): Insight[] {
  const ids = new Set(evidence.map((e) => e.id));
  return insights.filter((i) => i.evidenceIds.length > 0 && i.evidenceIds.every((id) => ids.has(id)) && i.text.trim().length > 0);
}

/** Prepara las evidencias: excluye variables sin unidad o sin datos suficientes. */
export function eligibleEvidence(evidence: Evidence[]): Evidence[] {
  return evidence.filter((e) => e.unit.trim() !== '' && e.stats.count > 0 && !e.stats.insufficient);
}

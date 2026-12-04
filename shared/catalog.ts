/**
 * Catálogo de los monitores actuales de GM_PLANTA, tomado del firmware entregado por el cliente.
 * Lo usan el seed (alta inicial) y el modo demostración. Todas las lecturas son SIN CALIBRAR:
 * los valores de concentración de MONITOR#3 son estimaciones históricas del firmware, no ppm validados.
 */
import type { Sensor, SensorWidget } from './types';

export type CatalogSensor = Omit<Sensor, 'id' | 'deviceId' | 'organizationId' | 'order'>;

export interface CatalogDevice {
  id: string;
  name: string;
  description: string;
  hardware: string;
  expectedReportIntervalMinutes: number;
  sensors: CatalogSensor[];
}

const sensor = (
  telemetryKey: string,
  name: string,
  variable: string,
  channel: string,
  unit: string,
  description: string,
  range: [number, number] | null,
  widget: SensorWidget,
  visible = true,
): CatalogSensor => ({
  telemetryKey,
  name,
  variable,
  channel,
  unit,
  description,
  calibrationStatus: 'SIN_CALIBRAR',
  minDisplay: range ? range[0] : null,
  maxDisplay: range ? range[1] : null,
  visible,
  widget,
});

const EST = 'Estimación con la fórmula histórica del firmware. NO es una medición calibrada en ppm.';

export const DEVICE_CATALOG: CatalogDevice[] = [
  {
    id: 'monitor-1',
    name: 'MONITOR#1',
    description: 'Monitor de monóxido de carbono (MQ-7).',
    hardware: 'NodeMCU ESP8266 · MQ-7 en A0',
    expectedReportIntervalMinutes: 45,
    sensors: [
      sensor('CO_raw', 'MQ-7 (promedio)', 'Monóxido de carbono — lectura ADC', 'A0', 'ADC', 'Promedio de 20 lecturas del ADC (0–1023). Sin calibración ppm.', [0, 1023], 'gauge'),
      sensor('CO_min', 'MQ-7 (mínimo)', 'Monóxido de carbono — mínimo del ciclo', 'A0', 'ADC', 'Mínimo de las 20 lecturas del ciclo.', [0, 1023], 'value'),
      sensor('CO_max', 'MQ-7 (máximo)', 'Monóxido de carbono — máximo del ciclo', 'A0', 'ADC', 'Máximo de las 20 lecturas del ciclo.', [0, 1023], 'value'),
    ],
  },
  {
    id: 'monitor-2',
    name: 'MONITOR#2',
    description: 'Monitor multigás: MQ-7 (CO), MQ-135 (calidad del aire) y MQ-4 (metano).',
    hardware: 'ESP8266 · ADS1115 0x49 (GAIN_ONE) · AIN1 MQ-7 · AIN2 MQ-135 · AIN3 MQ-4',
    expectedReportIntervalMinutes: 30,
    sensors: [
      sensor('CO_mV', 'MQ-7', 'Monóxido de carbono — voltaje del sensor', 'AIN1', 'mV', 'Voltaje estimado del sensor (factor de divisor 2, pendiente de confirmar).', [0, 5000], 'gauge'),
      sensor('MQ135_mV', 'MQ-135', 'Indicador multigás de calidad del aire — voltaje', 'AIN2', 'mV', 'Indicador multigás; no identifica un gas específico.', [0, 5000], 'gauge'),
      sensor('CH4_mV', 'MQ-4', 'Metano — voltaje del sensor', 'AIN3', 'mV', 'Voltaje estimado del sensor (factor de divisor 2, pendiente de confirmar).', [0, 5000], 'gauge'),
      sensor('CO_adc', 'MQ-7 ADC', 'Cuentas ADS1115', 'AIN1', 'cuentas', 'Promedio de 12 lecturas del ADS1115.', null, 'value', false),
      sensor('MQ135_adc', 'MQ-135 ADC', 'Cuentas ADS1115', 'AIN2', 'cuentas', 'Promedio de 12 lecturas del ADS1115.', null, 'value', false),
      sensor('CH4_adc', 'MQ-4 ADC', 'Cuentas ADS1115', 'AIN3', 'cuentas', 'Promedio de 12 lecturas del ADS1115.', null, 'value', false),
    ],
  },
  {
    id: 'monitor-3',
    name: 'MONITOR#3',
    description: 'Monitor de chimenea con 6 sensores electroquímicos/MQ en dos ADS1115.',
    hardware: 'ESP8266 · ADS1115 0x48 (A0 NO, A1 SO2, A2 HCl) · ADS1115 0x49 (A1 CO, A2 CO2/MQ-135, A3 NO2)',
    expectedReportIntervalMinutes: 30,
    sensors: [
      sensor('pin_NO_V', 'NO', 'Óxido nítrico — voltaje', '0x48 A0', 'V', 'Voltaje medido en el pin del ADS1115.', [0, 5], 'gauge'),
      sensor('pin_SO2_V', 'SO₂', 'Dióxido de azufre — voltaje', '0x48 A1', 'V', 'Voltaje medido en el pin del ADS1115.', [0, 5], 'gauge'),
      sensor('pin_HCL_V', 'HCl', 'Cloruro de hidrógeno — voltaje', '0x48 A2', 'V', 'Voltaje medido en el pin del ADS1115.', [0, 5], 'gauge'),
      sensor('pin_CO_V', 'CO', 'Monóxido de carbono — voltaje', '0x49 A1', 'V', 'Voltaje medido en el pin del ADS1115.', [0, 5], 'gauge'),
      sensor('pin_CO2_V', 'CO₂ (MQ-135)', 'Indicador MQ-135 — voltaje', '0x49 A2', 'V', 'Voltaje medido en el pin del ADS1115.', [0, 5], 'gauge'),
      sensor('pin_NO2_V', 'NO₂', 'Dióxido de nitrógeno — voltaje', '0x49 A3', 'V', 'Voltaje medido en el pin del ADS1115.', [0, 5], 'gauge'),
      sensor('NO', 'NO (estimado)', 'Óxido nítrico — estimación', '0x48 A0', 'est.', EST, [0, 250], 'chart'),
      sensor('SO2', 'SO₂ (estimado)', 'Dióxido de azufre — estimación', '0x48 A1', 'est.', EST, [0, 20], 'chart'),
      sensor('HCL', 'HCl (estimado)', 'Cloruro de hidrógeno — estimación', '0x48 A2', 'est.', EST, [0, 10], 'chart'),
      sensor('CO', 'CO (estimado)', 'Monóxido de carbono — estimación', '0x49 A1', 'est.', EST, null, 'chart'),
      sensor('CO2', 'CO₂ (estimado)', 'Indicador MQ-135 — estimación', '0x49 A2', 'est.', EST, null, 'chart'),
      sensor('NO2', 'NO₂ (estimado)', 'Dióxido de nitrógeno — estimación', '0x49 A3', 'est.', EST, [0, 10], 'chart'),
    ],
  },
];

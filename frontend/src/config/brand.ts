/**
 * Identidad visual configurable. Cambiar aquí el nombre, logotipo y colores
 * corporativos aplica el cambio a toda la plataforma (vía variables CSS).
 */
export interface BrandConfig {
  productName: string;
  tagline: string;
  concept: string;
  /** URL de logotipo (opcional). Si es null, se usa el ícono por defecto. */
  logoUrl: string | null;
  colors: Partial<Record<'bg' | 'surface' | 'surface-2' | 'border' | 'primary' | 'ok' | 'warn' | 'danger' | 'text' | 'muted', string>>;
}

export const brand: BrandConfig = {
  productName: 'GM_PLANTA',
  tagline: 'Plataforma Inteligente de Monitoreo Industrial',
  concept: 'Inteligencia y Monitoreo Industrial en Tiempo Real',
  logoUrl: null,
  colors: {},
};

export function applyBrand(b: BrandConfig = brand): void {
  const root = document.documentElement;
  for (const [k, v] of Object.entries(b.colors)) if (v) root.style.setProperty(`--gm-${k}`, v);
}

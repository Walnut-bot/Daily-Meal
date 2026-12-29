export const MASS_UNITS = ['mg', 'g', 'kg'] as const;
export const VOLUME_UNITS = ['ml', 'cl', 'dl', 'L'] as const;
export const COUNT_UNITS = ['piece'] as const;
export const CULINARY_UNITS = ['cac', 'cas', 'pincee'] as const;

export type MassUnit = (typeof MASS_UNITS)[number];
export type VolumeUnit = (typeof VOLUME_UNITS)[number];
export type CountUnit = (typeof COUNT_UNITS)[number];
export type CulinaryUnit = (typeof CULINARY_UNITS)[number];

export type MeasurementUnit = MassUnit | VolumeUnit | CountUnit | CulinaryUnit;

export const ALL_UNITS: readonly MeasurementUnit[] = [
  ...MASS_UNITS,
  ...VOLUME_UNITS,
  ...COUNT_UNITS,
  ...CULINARY_UNITS,
] as const;

export type UnitDimension = 'mass' | 'volume' | 'count' | 'culinary';

export const UNIT_LABELS: Record<MeasurementUnit, string> = {
  mg: 'mg',
  g: 'g',
  kg: 'kg',
  ml: 'ml',
  cl: 'cl',
  dl: 'dl',
  L: 'L',
  piece: 'pièce(s)',
  cac: 'c. à café',
  cas: 'c. à soupe',
  pincee: 'pincée(s)',
};

export function isMeasurementUnit(value: string): value is MeasurementUnit {
  return (ALL_UNITS as readonly string[]).includes(value);
}

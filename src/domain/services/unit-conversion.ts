import {
  COUNT_UNITS,
  CULINARY_UNITS,
  MASS_UNITS,
  type MeasurementUnit,
  type UnitDimension,
  VOLUME_UNITS,
} from '../entities/unit';

/**
 * Facteur vers l'unité pivot de la famille :
 * - Masse -> pivot `g`
 * - Volume -> pivot `ml`
 * - Unitaire -> pivot `piece`
 */
const PIVOT_FACTORS: Partial<Record<MeasurementUnit, number>> = {
  mg: 0.001,
  g: 1,
  kg: 1000,
  ml: 1,
  cl: 10,
  dl: 100,
  L: 1000,
  piece: 1,
};

export function getUnitDimension(unit: MeasurementUnit): UnitDimension {
  if ((MASS_UNITS as readonly string[]).includes(unit)) return 'mass';
  if ((VOLUME_UNITS as readonly string[]).includes(unit)) return 'volume';
  if ((COUNT_UNITS as readonly string[]).includes(unit)) return 'count';
  if ((CULINARY_UNITS as readonly string[]).includes(unit)) return 'culinary';
  throw new Error(`Unité non reconnue : ${String(unit)}`);
}

/**
 * Deux unités sont compatibles si et seulement si :
 * - elles sont identiques (ex. `cas` === `cas`, `piece` === `piece`), OU
 * - elles appartiennent toutes deux à `mass` (`mg`, `g`, `kg`), OU
 * - elles appartiennent toutes deux à `volume` (`ml`, `cl`, `dl`, `L`).
 *
 * Aucune conversion implicite n'est permise entre masse et volume,
 * ni entre mesures culinaires (`cac`, `cas`, `pincee`) et masse/volume.
 */
export function areUnitsCompatible(unitA: MeasurementUnit, unitB: MeasurementUnit): boolean {
  if (unitA === unitB) return true;
  const dimA = getUnitDimension(unitA);
  const dimB = getUnitDimension(unitB);
  if (dimA !== dimB) return false;
  return dimA === 'mass' || dimA === 'volume';
}

/**
 * Convertit `value` de `fromUnit` vers `toUnit` si les unités sont compatibles.
 * Retourne `null` si les unités sont incompatibles.
 */
export function convertQuantity(
  value: number,
  fromUnit: MeasurementUnit,
  toUnit: MeasurementUnit,
): number | null {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError('La quantité à convertir doit être un nombre fini positif ou nul.');
  }

  if (fromUnit === toUnit) {
    return roundClean(value);
  }

  if (!areUnitsCompatible(fromUnit, toUnit)) {
    return null;
  }

  const fromFactor = PIVOT_FACTORS[fromUnit];
  const toFactor = PIVOT_FACTORS[toUnit];
  if (fromFactor === undefined || toFactor === undefined) {
    return null;
  }

  const valueInPivot = value * fromFactor;
  return roundClean(valueInPivot / toFactor);
}

/**
 * Évite les artefacts flottants IEEE-754 (ex. 0.30000000000000004)
 * tout en préservant jusqu'à 6 décimales utiles (ex. mg <-> kg).
 */
function roundClean(num: number): number {
  return Math.round((num + Number.EPSILON) * 1_000_000) / 1_000_000;
}

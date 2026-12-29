import type { IngredientCategory } from '../entities/ingredient';
import type { PantryItem, PantryQuantity } from '../entities/pantry-item';
import type { MeasurementUnit } from '../entities/unit';
import { areUnitsCompatible, convertQuantity } from './unit-conversion';
import { formatLocalIsoDate } from './week-dates';

export type ExpirationUrgency = 'none' | 'expired' | 'expiring_today' | 'expiring_soon' | 'fresh';

export interface ExpirationEvaluation {
  urgency: ExpirationUrgency;
  daysUntilExpiration: number | null;
  label: string | null;
}

export type PantryStatusFilter = 'all' | 'expiring' | 'known' | 'unknown' | 'depleted';

export interface PantryFilterCriteria {
  statusFilter?: PantryStatusFilter | undefined;
  category?: IngredientCategory | null | undefined;
  searchQuery?: string | undefined;
  soonThresholdDays?: number | undefined;
}

function parseIsoDateToUtcMidnightMs(isoDate: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return null;
  }

  return dt.getTime();
}

/**
 * Convertit une saisie utilisateur `JJ/MM/AAAA` ou `AAAA-MM-JJ` en date ISO `AAAA-MM-JJ` valide.
 * Retourne `null` si la chaîne est vide, ou `'INVALID'` si la date n'existe pas au calendrier.
 */
export function parseFlexibleExpirationDate(rawInput: string): string | null | 'INVALID' {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  let isoCandidate = trimmed;
  const frMatch = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(trimmed);
  if (frMatch) {
    const day = String(Number(frMatch[1])).padStart(2, '0');
    const month = String(Number(frMatch[2])).padStart(2, '0');
    const year = frMatch[3];
    isoCandidate = `${year}-${month}-${day}`;
  }

  return parseIsoDateToUtcMidnightMs(isoCandidate) !== null ? isoCandidate : 'INVALID';
}

export function formatIsoDateToFrench(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function addDaysToIsoDate(baseDate: Date, daysToAdd: number): string {
  const next = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + daysToAdd,
  );
  return formatLocalIsoDate(next);
}

/**
 * Évalue de façon déterministe l'urgence de péremption d'un produit par rapport à `referenceIsoDate`.
 */
export function evaluateExpiration(
  expirationDate: string | null,
  referenceIsoDate: string,
  soonThresholdDays = 5,
): ExpirationEvaluation {
  if (!expirationDate) {
    return { urgency: 'none', daysUntilExpiration: null, label: null };
  }

  const expMs = parseIsoDateToUtcMidnightMs(expirationDate);
  const refMs = parseIsoDateToUtcMidnightMs(referenceIsoDate);
  if (expMs === null || refMs === null) {
    return { urgency: 'none', daysUntilExpiration: null, label: null };
  }

  const diffDays = Math.round((expMs - refMs) / 86_400_000);

  if (diffDays < 0) {
    const absDays = Math.abs(diffDays);
    return {
      urgency: 'expired',
      daysUntilExpiration: diffDays,
      label: absDays === 1 ? 'Périmé depuis hier' : `Périmé depuis ${absDays} j`,
    };
  }

  if (diffDays === 0) {
    return {
      urgency: 'expiring_today',
      daysUntilExpiration: 0,
      label: "Expire aujourd'hui",
    };
  }

  if (diffDays <= soonThresholdDays) {
    return {
      urgency: 'expiring_soon',
      daysUntilExpiration: diffDays,
      label: diffDays === 1 ? 'Expire demain' : `Expire dans ${diffDays} j`,
    };
  }

  return {
    urgency: 'fresh',
    daysUntilExpiration: diffDays,
    label: `Jusqu'au ${formatIsoDateToFrench(expirationDate)}`,
  };
}

export type MergePantryQuantityResult =
  | { ok: true; merged: PantryQuantity }
  | {
      ok: false;
      reason: 'incompatible_units';
      existingUnit: MeasurementUnit;
      incomingUnit: MeasurementUnit;
      message: string;
    };

/**
 * Additionne une nouvelle quantité connue à un stock existant si les unités sont compatibles.
 * Refuse explicitement toute conversion automatique entre unités incompatibles (ex. `g` et `piece`).
 */
export function combineKnownPantryQuantities(
  existing: PantryQuantity,
  incoming: { value: number; unit: MeasurementUnit },
): MergePantryQuantityResult {
  if (existing.state !== 'known') {
    return {
      ok: true,
      merged: { state: 'known', value: incoming.value, unit: incoming.unit },
    };
  }

  if (!areUnitsCompatible(existing.unit, incoming.unit)) {
    return {
      ok: false,
      reason: 'incompatible_units',
      existingUnit: existing.unit,
      incomingUnit: incoming.unit,
      message: `Impossible d'additionner automatiquement ${existing.unit} et ${incoming.unit} : unités incompatibles.`,
    };
  }

  const incomingInExistingUnit = convertQuantity(incoming.value, incoming.unit, existing.unit);
  if (incomingInExistingUnit === null) {
    return {
      ok: false,
      reason: 'incompatible_units',
      existingUnit: existing.unit,
      incomingUnit: incoming.unit,
      message: `Impossible d'additionner automatiquement ${existing.unit} et ${incoming.unit}.`,
    };
  }

  const sum = Math.round((existing.value + incomingInExistingUnit + Number.EPSILON) * 1000) / 1000;
  return {
    ok: true,
    merged: {
      state: 'known',
      value: sum,
      unit: existing.unit,
    },
  };
}

function tokenizeNormalized(input: string): string[] {
  const cleaned = input
    .trim()
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  return cleaned ? cleaned.split(/\s+/) : [];
}

export function filterPantryItems(
  items: readonly PantryItem[],
  criteria: PantryFilterCriteria,
  referenceIsoDate: string,
): PantryItem[] {
  const statusFilter = criteria.statusFilter ?? 'all';
  const targetCategory = criteria.category ?? null;
  const queryTokens = tokenizeNormalized(criteria.searchQuery ?? '');
  const threshold = criteria.soonThresholdDays ?? 5;

  const filtered = items.filter((item) => {
    if (targetCategory !== null && item.ingredientCategory !== targetCategory) {
      return false;
    }

    if (statusFilter === 'known' && item.quantity.state !== 'known') return false;
    if (statusFilter === 'unknown' && item.quantity.state !== 'unknown') return false;
    if (statusFilter === 'depleted' && item.quantity.state !== 'depleted') return false;

    if (statusFilter === 'expiring') {
      if (item.quantity.state === 'depleted') return false;
      const evaluation = evaluateExpiration(item.expirationDate, referenceIsoDate, threshold);
      if (
        evaluation.urgency !== 'expired' &&
        evaluation.urgency !== 'expiring_today' &&
        evaluation.urgency !== 'expiring_soon'
      ) {
        return false;
      }
    }

    if (queryTokens.length > 0) {
      const candidateWords = tokenizeNormalized(item.ingredientName);
      const matchesAll = queryTokens.every((qt) =>
        candidateWords.some((word) => word.startsWith(qt)),
      );
      if (!matchesAll) return false;
    }

    return true;
  });

  if (statusFilter === 'expiring') {
    return [...filtered].sort((a, b) =>
      (a.expirationDate ?? '9999-12-31').localeCompare(b.expirationDate ?? '9999-12-31'),
    );
  }

  return [...filtered].sort((a, b) => {
    // Les ingrédients épuisés sont placés en bas de liste en vue globale
    const aDepleted = a.quantity.state === 'depleted' ? 1 : 0;
    const bDepleted = b.quantity.state === 'depleted' ? 1 : 0;
    if (aDepleted !== bDepleted) return aDepleted - bDepleted;

    return a.ingredientName.localeCompare(b.ingredientName, 'fr');
  });
}

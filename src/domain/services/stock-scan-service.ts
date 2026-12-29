import type { Ingredient, IngredientAlias } from '../entities/ingredient';
import type { PantryItem, PantryQuantity } from '../entities/pantry-item';
import {
  type DetectedIngredientCandidate,
  type ReviewableScanItem,
  type ScanConfidence,
  type ScanMatchSource,
  type StockScanErrorCode,
} from '../entities/stock-scan';
import type { MeasurementUnit } from '../entities/unit';
import { normalizeIngredientName } from './ingredient-normalizer';
import { combineKnownPantryQuantities } from './pantry-service';

const CONFIDENCE_RANK: Record<ScanConfidence, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

function parsePositiveDecimal(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed.replace(',', '.'));
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 1000) / 1000 : null;
}

/**
 * Déduplique les candidats retournés par l'IA (ex. même ingrédient vu sur 2 photos).
 * Conserve la meilleure confiance et n'invente jamais une quantité en cas d'écart.
 */
export function deduplicateDetectedCandidates(
  candidates: readonly DetectedIngredientCandidate[],
): DetectedIngredientCandidate[] {
  const map = new Map<string, DetectedIngredientCandidate>();

  for (const item of candidates) {
    const cleanName = item.name.trim();
    const normKey = normalizeIngredientName(cleanName);
    if (!normKey) continue;

    // Ne jamais garder une quantité orpheline sans unité valide ni une unité sans quantité
    const cleanQty =
      item.quantity !== null &&
      Number.isFinite(item.quantity) &&
      item.quantity > 0 &&
      item.unit !== null
        ? Math.round(item.quantity * 1000) / 1000
        : null;
    const cleanUnit = cleanQty !== null ? item.unit : null;

    const existing = map.get(normKey);
    if (!existing) {
      map.set(normKey, {
        name: cleanName,
        quantity: cleanQty,
        unit: cleanUnit,
        confidence: item.confidence,
      });
      continue;
    }

    const bestConfidence =
      CONFIDENCE_RANK[item.confidence] >= CONFIDENCE_RANK[existing.confidence]
        ? item.confidence
        : existing.confidence;

    let mergedQty = existing.quantity;
    let mergedUnit = existing.unit;

    if (existing.quantity === null && cleanQty !== null && cleanUnit !== null) {
      mergedQty = cleanQty;
      mergedUnit = cleanUnit;
    } else if (
      existing.quantity !== null &&
      cleanQty !== null &&
      (existing.quantity !== cleanQty || existing.unit !== cleanUnit)
    ) {
      // Ambiguïté entre 2 photos : préférer quantité inconnue plutôt qu'inventer une somme
      mergedQty = null;
      mergedUnit = null;
    }

    map.set(normKey, {
      name: existing.name,
      quantity: mergedQty,
      unit: mergedUnit,
      confidence: bestConfidence,
    });
  }

  return Array.from(map.values()).sort(
    (a, b) => CONFIDENCE_RANK[b.confidence] - CONFIDENCE_RANK[a.confidence],
  );
}

/**
 * Rapproche chaque ingrédient détecté par l'IA avec le référentiel accessible à l'utilisateur :
 * 1. Ingrédient global officiel (`userId === null`) par `normalizedName`
 * 2. Ingrédient personnel (`userId !== null`) par `normalizedName`
 * 3. Synonyme (`ingredient_aliases`) personnel puis global par `normalizedAlias`
 *
 * Règles de prudence Phase 8 :
 * - Les détections `medium` / `low` ou sans correspondance sont décochées par défaut (`selected: false`).
 * - Les quantités détectées ne sont pré-remplies en `known` que si `confidence === 'high'` et couple `(quantity, unit)` valide.
 * - Aucune fraîcheur ni date de péremption n'est jamais déduite depuis une photo.
 */
export function matchDetectedIngredientsToCatalog(
  candidates: readonly DetectedIngredientCandidate[],
  catalogIngredients: readonly Ingredient[],
  aliases: readonly IngredientAlias[],
  existingPantryItems: readonly PantryItem[],
): ReviewableScanItem[] {
  const deduped = deduplicateDetectedCandidates(candidates);

  const ingredientById = new Map<string, Ingredient>();
  const globalByNorm = new Map<string, Ingredient>();
  const personalByNorm = new Map<string, Ingredient>();

  for (const ing of catalogIngredients) {
    ingredientById.set(ing.id, ing);
    if (ing.userId === null) {
      globalByNorm.set(ing.normalizedName, ing);
    } else {
      personalByNorm.set(ing.normalizedName, ing);
    }
  }

  const personalAliasByNorm = new Map<string, Ingredient>();
  const globalAliasByNorm = new Map<string, Ingredient>();

  for (const alias of aliases) {
    const target = ingredientById.get(alias.ingredientId);
    if (!target) continue;
    if (alias.userId !== null) {
      personalAliasByNorm.set(alias.normalizedAlias, target);
    } else {
      globalAliasByNorm.set(alias.normalizedAlias, target);
    }
  }

  const pantryByIngredientId = new Map<string, PantryItem>();
  for (const item of existingPantryItems) {
    pantryByIngredientId.set(item.ingredientId, item);
  }

  const seenMatchedIds = new Set<string>();
  const results: ReviewableScanItem[] = [];

  deduped.forEach((candidate, index) => {
    const normalizedName = normalizeIngredientName(candidate.name);
    let matchedIngredient: Ingredient | null = null;
    let matchSource: ScanMatchSource = 'unmatched';

    const globalMatch = globalByNorm.get(normalizedName);
    const personalMatch = personalByNorm.get(normalizedName);
    const personalAliasMatch = personalAliasByNorm.get(normalizedName);
    const globalAliasMatch = globalAliasByNorm.get(normalizedName);

    if (globalMatch) {
      matchedIngredient = globalMatch;
      matchSource = 'catalog_exact';
    } else if (personalMatch) {
      matchedIngredient = personalMatch;
      matchSource = 'personal_exact';
    } else if (personalAliasMatch) {
      matchedIngredient = personalAliasMatch;
      matchSource = 'alias_exact';
    } else if (globalAliasMatch) {
      matchedIngredient = globalAliasMatch;
      matchSource = 'alias_exact';
    }

    // Éviter deux lignes pointant vers le même ingrédient canonique (ex. "maïs" et "maïs doux")
    if (matchedIngredient) {
      if (seenMatchedIds.has(matchedIngredient.id)) {
        return;
      }
      seenMatchedIds.add(matchedIngredient.id);
    }

    const isHighConfidence = candidate.confidence === 'high';
    const hasReliableQuantity =
      isHighConfidence && candidate.quantity !== null && candidate.unit !== null;
    const isUncertain = !isHighConfidence || matchedIngredient === null;

    const existingPantry = matchedIngredient
      ? pantryByIngredientId.get(matchedIngredient.id)
      : undefined;

    results.push({
      localId: `scan-${normalizedName || index}-${index}`,
      detectedName: candidate.name,
      normalizedName,
      confidence: candidate.confidence,
      isUncertain,
      matchedIngredient,
      matchSource,
      selected: isHighConfidence && matchedIngredient !== null,
      quantityState: hasReliableQuantity ? 'known' : 'unknown',
      quantityText:
        hasReliableQuantity && candidate.quantity !== null ? String(candidate.quantity) : '',
      unit: hasReliableQuantity
        ? candidate.unit
        : (matchedIngredient?.defaultUnit ?? candidate.unit ?? null),
      newIngredientCategory: 'other',
      newIngredientDefaultUnit: candidate.unit ?? 'piece',
      mergeStrategy: existingPantry?.quantity.state === 'known' ? 'combine' : 'replace',
    });
  });

  return results;
}

export interface ConfirmedScanPlanItem {
  localId: string;
  existingIngredient: Ingredient | null;
  newIngredientInput: {
    name: string;
    category: ReviewableScanItem['newIngredientCategory'];
    defaultUnit: MeasurementUnit | null;
  } | null;
  quantity: PantryQuantity;
}

export type ConfirmedScanPlanResult =
  { ok: true; items: ConfirmedScanPlanItem[] } | { ok: false; localId: string; message: string };

/**
 * Valide l'ensemble des lignes cochées par l'utilisateur avant toute écriture en base :
 * - Ignore totalement les éléments non confirmés (`selected === false`).
 * - Refuse les quantités invalides ou les cumuls entre unités incompatibles.
 */
export function buildConfirmedScanSavePlan(
  items: readonly ReviewableScanItem[],
  existingPantryItems: readonly PantryItem[],
): ConfirmedScanPlanResult {
  const selectedItems = items.filter((item) => item.selected);
  if (selectedItems.length === 0) {
    return {
      ok: false,
      localId: '',
      message: 'Sélectionnez au moins un ingrédient confirmé avant d’enregistrer.',
    };
  }

  const pantryByIngredientId = new Map<string, PantryItem>();
  for (const p of existingPantryItems) {
    pantryByIngredientId.set(p.ingredientId, p);
  }

  const plan: ConfirmedScanPlanItem[] = [];

  for (const item of selectedItems) {
    let quantity: PantryQuantity;

    if (item.quantityState === 'unknown') {
      quantity = { state: 'unknown' };
    } else {
      const parsedVal = parsePositiveDecimal(item.quantityText);
      if (parsedVal === null) {
        return {
          ok: false,
          localId: item.localId,
          message: `Quantité invalide pour « ${item.matchedIngredient?.name ?? item.detectedName} ». Indiquez un nombre > 0 ou passez en « Quantité inconnue ».`,
        };
      }
      if (item.unit === null) {
        return {
          ok: false,
          localId: item.localId,
          message: `Choisissez une unité pour « ${item.matchedIngredient?.name ?? item.detectedName} » ou passez en « Quantité inconnue ».`,
        };
      }

      const existing = item.matchedIngredient
        ? pantryByIngredientId.get(item.matchedIngredient.id)
        : undefined;

      if (existing?.quantity.state === 'known' && item.mergeStrategy === 'combine') {
        const merged = combineKnownPantryQuantities(existing.quantity, {
          value: parsedVal,
          unit: item.unit,
        });
        if (!merged.ok) {
          return {
            ok: false,
            localId: item.localId,
            message: `${item.matchedIngredient?.name ?? item.detectedName} : ${merged.message} Choisissez « Remplacer » ou changez l'unité.`,
          };
        }
        quantity = merged.merged;
      } else {
        quantity = {
          state: 'known',
          value: parsedVal,
          unit: item.unit,
        };
      }
    }

    if (item.matchedIngredient) {
      plan.push({
        localId: item.localId,
        existingIngredient: item.matchedIngredient,
        newIngredientInput: null,
        quantity,
      });
    } else {
      const trimmedName = item.detectedName.trim();
      if (trimmedName.length < 2) {
        return {
          ok: false,
          localId: item.localId,
          message: 'Le nom d’un nouvel ingrédient personnel doit contenir au moins 2 caractères.',
        };
      }
      plan.push({
        localId: item.localId,
        existingIngredient: null,
        newIngredientInput: {
          name: trimmedName,
          category: item.newIngredientCategory,
          defaultUnit: item.newIngredientDefaultUnit,
        },
        quantity,
      });
    }
  }

  return { ok: true, items: plan };
}

export function mapStockScanErrorToFrench(
  code: StockScanErrorCode | string | undefined,
  fallbackMessage?: string,
): string {
  switch (code) {
    case 'UNAUTHORIZED':
      return 'Votre session a expiré. Veuillez vous reconnecter avant d’analyser une photo.';
    case 'AI_NOT_CONFIGURED':
      return "La reconnaissance photo IA n'est pas encore activée sur le serveur (clé GEMINI_API_KEY ou OPENAI_API_KEY manquante). Vous pouvez ajouter vos ingrédients manuellement.";
    case 'AI_QUOTA_EXHAUSTED':
      return "Le compte API IA n'a plus de crédits disponibles. Configurez une clé gratuite Gemini (Google AI Studio) ou rechargez votre compte API.";
    case 'AI_AUTH_ERROR':
      return 'La clé API IA configurée sur le serveur semble invalide ou révoquée. Vérifiez vos secrets Supabase.';
    case 'CONSENT_REQUIRED':
      return "Veuillez confirmer votre accord avant d'envoyer les photos vers le service d'analyse externe.";
    case 'TOO_MANY_IMAGES':
      return 'Vous pouvez analyser jusqu’à 3 photos maximum par envoi.';
    case 'IMAGE_TOO_LARGE':
      return 'Une ou plusieurs photos dépassent la taille maximale autorisée. Réessayez avec une image plus légère.';
    case 'INVALID_IMAGE':
      return "Format d'image invalide ou illisible. Sélectionnez une photo JPEG, PNG ou WebP.";
    case 'RATE_LIMIT_EXCEEDED':
      return "Limite temporaire d'analyses photo atteinte pour maîtriser les coûts. Continuez en ajout manuel ou réessayez plus tard.";
    case 'UPSTREAM_TIMEOUT':
      return "L'analyse photo a pris trop de temps. Vérifiez votre connexion ou réessayez avec une seule photo.";
    case 'UPSTREAM_RATE_LIMIT':
      return "Le service d'analyse photo est temporairement saturé. Réessayez dans un instant.";
    case 'MALFORMED_AI_RESPONSE':
      return "L'analyse a retourné un format inattendu. Réessayez avec une photo plus nette ou ajoutez vos ingrédients manuellement.";
    case 'NETWORK_ERROR':
      return 'Impossible de contacter le serveur. Vérifiez votre connexion Internet : la reconnaissance photo nécessite un accès réseau.';
    case 'UPSTREAM_ERROR':
      return "Le service d'analyse photo n'a pas pu traiter votre image. Réessayez ou utilisez l'ajout manuel.";
    default:
      return (
        fallbackMessage ??
        "Une erreur est survenue lors de l'analyse photo. Vous pouvez réessayer ou ajouter vos ingrédients manuellement."
      );
  }
}

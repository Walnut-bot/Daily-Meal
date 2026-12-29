import type { IngredientCategory } from '../entities/ingredient';
import type { PantryItem } from '../entities/pantry-item';
import type { MealPlanEntry } from '../entities/planning';
import type { Recipe } from '../entities/recipe';
import type { ShoppingListItem } from '../entities/shopping';
import { type MeasurementUnit, UNIT_LABELS } from '../entities/unit';
import { combineKnownPantryQuantities, type MergePantryQuantityResult } from './pantry-service';
import { areUnitsCompatible, convertQuantity, getUnitDimension } from './unit-conversion';

export const SHOPPING_CATEGORY_ORDER: readonly IngredientCategory[] = [
  'produce',
  'bakery',
  'meat_fish',
  'dairy_eggs',
  'grocery',
  'frozen',
  'condiments_spices',
  'beverages',
  'other',
] as const;

export interface GeneratedShoppingItemDraft {
  ingredientId: string;
  displayName: string;
  category: IngredientCategory;
  quantity: number | null;
  unit: MeasurementUnit | null;
  sourceRecipeTitles: string[];
  note: string | null;
  reason: 'missing' | 'insufficient' | 'unknown_stock' | 'incompatible_unit';
}

export interface ShoppingGenerationResult {
  /** Articles certains à acheter (absents, épuisés ou quantité insuffisante). */
  itemsToBuy: GeneratedShoppingItemDraft[];
  /** Articles présents en stock mais non vérifiables (quantité inconnue ou unité incompatible). */
  itemsToVerify: GeneratedShoppingItemDraft[];
  /** Nombre de besoins d'ingrédients entièrement couverts de façon vérifiée par le stock. */
  coveredCount: number;
  plannedMealCount: number;
  warnings: string[];
}

type BucketKey =
  'mass' | 'volume' | 'count' | 'culinary:cac' | 'culinary:cas' | 'culinary:pincee' | 'unspecified';

interface NeedBucket {
  key: BucketKey;
  pivotUnit: MeasurementUnit | null;
  totalQuantity: number | null;
  sourceRecipeTitles: Set<string>;
}

function roundQty(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

function bucketForUnit(unit: MeasurementUnit | null): {
  key: BucketKey;
  pivotUnit: MeasurementUnit | null;
} {
  if (unit === null) {
    return { key: 'unspecified', pivotUnit: null };
  }
  const dim = getUnitDimension(unit);
  if (dim === 'mass') return { key: 'mass', pivotUnit: 'g' };
  if (dim === 'volume') return { key: 'volume', pivotUnit: 'ml' };
  if (dim === 'count') return { key: 'count', pivotUnit: 'piece' };
  return { key: `culinary:${unit}` as BucketKey, pivotUnit: unit };
}

/**
 * Formate une quantité pivot (`g` ou `ml`) dans l'unité d'affichage la plus lisible
 * (ex. `1500 g` -> `1.5 kg`, `1250 ml` -> `1.25 L`).
 */
export function normalizeDisplayQuantity(
  quantity: number | null,
  unit: MeasurementUnit | null,
): { quantity: number | null; unit: MeasurementUnit | null } {
  if (quantity === null || unit === null) {
    return { quantity: null, unit: null };
  }

  const rounded = roundQty(quantity);

  if (unit === 'g' && rounded >= 1000) {
    const kg = convertQuantity(rounded, 'g', 'kg');
    if (kg !== null) return { quantity: roundQty(kg), unit: 'kg' };
  }
  if (unit === 'ml' && rounded >= 1000) {
    const liters = convertQuantity(rounded, 'ml', 'L');
    if (liters !== null) return { quantity: roundQty(liters), unit: 'L' };
  }
  if (unit === 'mg' && rounded >= 1000) {
    const grams = convertQuantity(rounded, 'mg', 'g');
    if (grams !== null) return normalizeDisplayQuantity(grams, 'g');
  }

  return { quantity: rounded, unit };
}

function formatQtyText(qty: number, unit: MeasurementUnit): string {
  const formatted = Number.isInteger(qty) ? String(qty) : String(roundQty(qty)).replace('.', ',');
  return `${formatted} ${UNIT_LABELS[unit]}`;
}

/**
 * Générateur de liste de courses intelligente (Phase 10) :
 * - agrège tous les ingrédients requis par les repas planifiés, mis à l'échelle des portions ;
 * - fusionne les occurrences d'un même ingrédient aux unités compatibles vers leur pivot (`g`, `ml`, `piece` ou unité culinaire identique) ;
 * - conserve séparées les occurrences aux unités incompatibles (ex. `200 g` et `3 pièces` de tomates) ;
 * - compare avec le stock disponible (avec conversion des unités compatibles et sans double comptage) ;
 * - ne prétend JAMAIS qu'un stock inconnu ou d'unité incompatible suffit : il est isolé dans `itemsToVerify`.
 */
export function generateShoppingListFromPlan(params: {
  entries: readonly MealPlanEntry[];
  recipes: readonly Recipe[];
  pantryItems: readonly PantryItem[];
  ingredientCategoryById?: ReadonlyMap<string, IngredientCategory> | undefined;
  includeOptional?: boolean | undefined;
}): ShoppingGenerationResult {
  const includeOptional = params.includeOptional ?? false;
  const recipeById = new Map<string, Recipe>();
  for (const r of params.recipes) {
    recipeById.set(r.id, r);
  }

  const pantryById = new Map<string, PantryItem>();
  for (const p of params.pantryItems) {
    pantryById.set(p.ingredientId, p);
  }

  const aggregated = new Map<
    string,
    {
      ingredientId: string;
      displayName: string;
      category: IngredientCategory;
      buckets: Map<BucketKey, NeedBucket>;
    }
  >();

  let plannedMealCount = 0;
  let skippedMeals = 0;

  for (const entry of params.entries) {
    const recipe = recipeById.get(entry.recipeId);
    if (!recipe || recipe.isDraft || recipe.deletedAt !== null) {
      skippedMeals += 1;
      continue;
    }

    plannedMealCount += 1;
    const baseServings = recipe.servings && recipe.servings > 0 ? recipe.servings : 1;
    const scaleFactor = entry.servings > 0 ? entry.servings / baseServings : 1;

    for (const ri of recipe.ingredients) {
      if (ri.isOptional && !includeOptional) continue;

      let group = aggregated.get(ri.ingredientId);
      if (!group) {
        const category =
          params.ingredientCategoryById?.get(ri.ingredientId) ??
          pantryById.get(ri.ingredientId)?.ingredientCategory ??
          'other';
        group = {
          ingredientId: ri.ingredientId,
          displayName: ri.ingredientName,
          category,
          buckets: new Map(),
        };
        aggregated.set(ri.ingredientId, group);
      }

      const { key, pivotUnit } = bucketForUnit(ri.unit);
      let bucket = group.buckets.get(key);
      if (!bucket) {
        bucket = {
          key,
          pivotUnit,
          totalQuantity: pivotUnit === null ? null : 0,
          sourceRecipeTitles: new Set(),
        };
        group.buckets.set(key, bucket);
      }

      bucket.sourceRecipeTitles.add(recipe.title);

      if (pivotUnit !== null && ri.quantity !== null && ri.unit !== null) {
        const scaled = ri.quantity * scaleFactor;
        const converted = convertQuantity(scaled, ri.unit, pivotUnit);
        if (converted !== null) {
          bucket.totalQuantity = roundQty((bucket.totalQuantity ?? 0) + converted);
        }
      }
    }
  }

  const itemsToBuy: GeneratedShoppingItemDraft[] = [];
  const itemsToVerify: GeneratedShoppingItemDraft[] = [];
  const warnings: string[] = [];
  let coveredCount = 0;

  if (skippedMeals > 0) {
    warnings.push(
      `${skippedMeals} repas planifié(s) ignoré(s) car la recette associée est supprimée ou encore en brouillon.`,
    );
  }

  for (const group of aggregated.values()) {
    const pantryItem = pantryById.get(group.ingredientId);
    const hasIncompatibleMultiBuckets =
      Array.from(group.buckets.values()).filter((b) => b.key !== 'unspecified').length > 1;

    // Pool mutable de stock connu pour éviter de déduire deux fois le même stock
    let remainingKnownStock: { value: number; unit: MeasurementUnit } | null =
      pantryItem && pantryItem.quantity.state === 'known'
        ? { value: pantryItem.quantity.value, unit: pantryItem.quantity.unit }
        : null;

    // Ordonner les seaux déterministiquement
    const buckets = Array.from(group.buckets.values()).sort((a, b) => a.key.localeCompare(b.key));

    for (const bucket of buckets) {
      const titles = Array.from(bucket.sourceRecipeTitles).sort((a, b) => a.localeCompare(b, 'fr'));
      const separateBucketNote = hasIncompatibleMultiBuckets
        ? 'Unités différentes dans vos recettes : ligne conservée séparément.'
        : null;

      // 1. Ingrédient absent ou épuisé
      if (!pantryItem || pantryItem.quantity.state === 'depleted') {
        const display = normalizeDisplayQuantity(bucket.totalQuantity, bucket.pivotUnit);
        itemsToBuy.push({
          ingredientId: group.ingredientId,
          displayName: group.displayName,
          category: group.category,
          quantity: display.quantity,
          unit: display.unit,
          sourceRecipeTitles: titles,
          note: separateBucketNote,
          reason: 'missing',
        });
        continue;
      }

      // 2. Quantité inconnue en stock -> jamais considérée suffisante avec certitude
      if (pantryItem.quantity.state === 'unknown') {
        const display = normalizeDisplayQuantity(bucket.totalQuantity, bucket.pivotUnit);
        itemsToVerify.push({
          ingredientId: group.ingredientId,
          displayName: group.displayName,
          category: group.category,
          quantity: display.quantity,
          unit: display.unit,
          sourceRecipeTitles: titles,
          note: [
            'Présent dans votre stock mais quantité inconnue : vérifiez si vous en avez assez.',
            separateBucketNote,
          ]
            .filter(Boolean)
            .join(' '),
          reason: 'unknown_stock',
        });
        continue;
      }

      // 3. Stock connu, recette sans quantité chiffrée ("au goût") -> couvert tant qu'il reste du stock > 0
      if (bucket.pivotUnit === null || bucket.totalQuantity === null) {
        if (remainingKnownStock && remainingKnownStock.value > 0) {
          coveredCount += 1;
        } else {
          itemsToBuy.push({
            ingredientId: group.ingredientId,
            displayName: group.displayName,
            category: group.category,
            quantity: null,
            unit: null,
            sourceRecipeTitles: titles,
            note: separateBucketNote,
            reason: 'missing',
          });
        }
        continue;
      }

      // 4. Stock connu et besoin chiffré -> vérifier compatibilité d'unités
      if (!remainingKnownStock || !areUnitsCompatible(remainingKnownStock.unit, bucket.pivotUnit)) {
        const display = normalizeDisplayQuantity(bucket.totalQuantity, bucket.pivotUnit);
        const stockText = formatQtyText(pantryItem.quantity.value, pantryItem.quantity.unit);
        itemsToVerify.push({
          ingredientId: group.ingredientId,
          displayName: group.displayName,
          category: group.category,
          quantity: display.quantity,
          unit: display.unit,
          sourceRecipeTitles: titles,
          note: [
            `Unité différente en stock (${stockText}) : comparaison exacte impossible, vérifiez avant achat.`,
            separateBucketNote,
          ]
            .filter(Boolean)
            .join(' '),
          reason: 'incompatible_unit',
        });
        continue;
      }

      const availableInBucketUnit = convertQuantity(
        remainingKnownStock.value,
        remainingKnownStock.unit,
        bucket.pivotUnit,
      );

      if (availableInBucketUnit === null) {
        const display = normalizeDisplayQuantity(bucket.totalQuantity, bucket.pivotUnit);
        itemsToVerify.push({
          ingredientId: group.ingredientId,
          displayName: group.displayName,
          category: group.category,
          quantity: display.quantity,
          unit: display.unit,
          sourceRecipeTitles: titles,
          note: 'Conversion impossible avec le stock actuel.',
          reason: 'incompatible_unit',
        });
        continue;
      }

      if (availableInBucketUnit >= bucket.totalQuantity) {
        coveredCount += 1;
        const leftInBucket = roundQty(availableInBucketUnit - bucket.totalQuantity);
        const leftInStockUnit = convertQuantity(
          leftInBucket,
          bucket.pivotUnit,
          remainingKnownStock.unit,
        );
        remainingKnownStock =
          leftInStockUnit !== null && leftInStockUnit > 0
            ? { value: roundQty(leftInStockUnit), unit: remainingKnownStock.unit }
            : null;
      } else {
        const missingQty = roundQty(bucket.totalQuantity - availableInBucketUnit);
        remainingKnownStock = null;
        const display = normalizeDisplayQuantity(missingQty, bucket.pivotUnit);
        const noteParts: string[] = [];
        if (availableInBucketUnit > 0) {
          const availDisplay = normalizeDisplayQuantity(availableInBucketUnit, bucket.pivotUnit);
          if (availDisplay.quantity !== null && availDisplay.unit !== null) {
            noteParts.push(
              `Déjà ${formatQtyText(availDisplay.quantity, availDisplay.unit)} en stock.`,
            );
          }
        }
        if (separateBucketNote) noteParts.push(separateBucketNote);

        itemsToBuy.push({
          ingredientId: group.ingredientId,
          displayName: group.displayName,
          category: group.category,
          quantity: display.quantity,
          unit: display.unit,
          sourceRecipeTitles: titles,
          note: noteParts.length > 0 ? noteParts.join(' ') : null,
          reason: availableInBucketUnit > 0 ? 'insufficient' : 'missing',
        });
      }
    }
  }

  if (itemsToVerify.length > 0) {
    warnings.push(
      `${itemsToVerify.length} ingrédient(s) nécessitent une vérification (quantité inconnue ou unité incompatible en stock).`,
    );
  }

  const categoryRank = (cat: IngredientCategory) => {
    const idx = SHOPPING_CATEGORY_ORDER.indexOf(cat);
    return idx === -1 ? SHOPPING_CATEGORY_ORDER.length : idx;
  };

  const sortDrafts = (a: GeneratedShoppingItemDraft, b: GeneratedShoppingItemDraft) => {
    const cDiff = categoryRank(a.category) - categoryRank(b.category);
    if (cDiff !== 0) return cDiff;
    return a.displayName.localeCompare(b.displayName, 'fr');
  };

  return {
    itemsToBuy: itemsToBuy.sort(sortDrafts),
    itemsToVerify: itemsToVerify.sort(sortDrafts),
    coveredCount,
    plannedMealCount,
    warnings,
  };
}

/**
 * Fusionne intelligemment les brouillons générés dans la liste de courses existante :
 * - si un article non acheté avec le même `ingredientId` et une unité compatible existe déjà, on cumule les quantités ;
 * - si les unités sont incompatibles ou les quantités absentes, on conserve une ligne séparée sans fusion trompeuse.
 */
export function mergeDraftsIntoShoppingList(params: {
  existingItems: readonly ShoppingListItem[];
  drafts: readonly GeneratedShoppingItemDraft[];
  userId: string;
  idFactory: () => string;
  nowIso: string;
}): ShoppingListItem[] {
  const working = params.existingItems.map((item) => ({ ...item }));
  const touched: ShoppingListItem[] = [];
  const touchedIds = new Set<string>();

  for (const draft of params.drafts) {
    let matchIndex = -1;

    const draftUnit = draft.unit;
    if (draft.quantity !== null && draftUnit !== null) {
      matchIndex = working.findIndex(
        (existing) =>
          !existing.isPurchased &&
          existing.ingredientId === draft.ingredientId &&
          existing.quantity !== null &&
          existing.unit !== null &&
          areUnitsCompatible(existing.unit, draftUnit),
      );
    } else {
      matchIndex = working.findIndex(
        (existing) =>
          !existing.isPurchased &&
          existing.ingredientId === draft.ingredientId &&
          existing.quantity === null &&
          existing.unit === null,
      );
    }

    if (matchIndex !== -1) {
      const existing = working[matchIndex];
      if (!existing) continue;

      if (
        existing.quantity !== null &&
        existing.unit !== null &&
        draft.quantity !== null &&
        draft.unit !== null
      ) {
        const dim = getUnitDimension(existing.unit);
        const targetPivot: MeasurementUnit =
          dim === 'mass' ? 'g' : dim === 'volume' ? 'ml' : existing.unit;
        const a = convertQuantity(existing.quantity, existing.unit, targetPivot);
        const b = convertQuantity(draft.quantity, draft.unit, targetPivot);
        if (a !== null && b !== null) {
          const merged = normalizeDisplayQuantity(a + b, targetPivot);
          const updated: ShoppingListItem = {
            ...existing,
            quantity: merged.quantity,
            unit: merged.unit,
            updatedAt: params.nowIso,
          };
          working[matchIndex] = updated;
          if (!touchedIds.has(updated.id)) {
            touchedIds.add(updated.id);
            touched.push(updated);
          } else {
            const idx = touched.findIndex((t) => t.id === updated.id);
            if (idx !== -1) touched[idx] = updated;
          }
          continue;
        }
      }
      // Ligne sans quantité déjà présente : éviter un doublon inutile
      continue;
    }

    const created: ShoppingListItem = {
      id: params.idFactory(),
      userId: params.userId,
      ingredientId: draft.ingredientId,
      customLabel: null,
      displayName: draft.displayName,
      category: draft.category,
      quantity: draft.quantity,
      unit: draft.unit,
      isPurchased: false,
      createdAt: params.nowIso,
      updatedAt: params.nowIso,
    };
    working.push(created);
    touchedIds.add(created.id);
    touched.push(created);
  }

  return touched;
}

export interface ShoppingCategorySection {
  category: IngredientCategory;
  items: ShoppingListItem[];
}

export function groupShoppingItemsByCategory(
  items: readonly ShoppingListItem[],
): ShoppingCategorySection[] {
  const map = new Map<IngredientCategory, ShoppingListItem[]>();
  for (const item of items) {
    const list = map.get(item.category);
    if (list) list.push(item);
    else map.set(item.category, [item]);
  }

  return SHOPPING_CATEGORY_ORDER.filter((cat) => map.has(cat)).map((cat) => ({
    category: cat,
    items: (map.get(cat) ?? []).sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr')),
  }));
}

export interface PantryTransferCandidate {
  shoppingItem: ShoppingListItem;
  existingPantryItem: PantryItem | null;
  status: 'new_known' | 'new_unknown' | 'combine_compatible' | 'incompatible_units' | 'skip_custom';
  proposedQuantity: PantryItem['quantity'];
  message: string;
}

/**
 * Prépare la confirmation humaine avant de transférer les articles cochés « achetés »
 * vers `Mon stock` (aucun écrasement silencieux en cas d'unité incompatible).
 */
export function buildPantryTransferPreviews(
  purchasedItems: readonly ShoppingListItem[],
  pantryItems: readonly PantryItem[],
): PantryTransferCandidate[] {
  const pantryByIngredientId = new Map<string, PantryItem>();
  for (const p of pantryItems) {
    pantryByIngredientId.set(p.ingredientId, p);
  }

  return purchasedItems.map((shoppingItem) => {
    if (!shoppingItem.ingredientId) {
      return {
        shoppingItem,
        existingPantryItem: null,
        status: 'skip_custom',
        proposedQuantity: { state: 'unknown' },
        message: 'Article libre non lié au référentiel : ignoré du transfert automatique.',
      };
    }

    const existing = pantryByIngredientId.get(shoppingItem.ingredientId) ?? null;

    if (shoppingItem.quantity === null || shoppingItem.unit === null) {
      return {
        shoppingItem,
        existingPantryItem: existing,
        status: 'new_unknown',
        proposedQuantity:
          existing && existing.quantity.state === 'known'
            ? existing.quantity
            : { state: 'unknown' },
        message: existing
          ? 'Quantité non précisée sur la liste : conservera votre stock actuel ou marquera présent.'
          : 'Ajouté au stock avec quantité inconnue.',
      };
    }

    if (!existing || existing.quantity.state !== 'known') {
      return {
        shoppingItem,
        existingPantryItem: existing,
        status: 'new_known',
        proposedQuantity: {
          state: 'known',
          value: shoppingItem.quantity,
          unit: shoppingItem.unit,
        },
        message: `Sera ajouté : ${formatQtyText(shoppingItem.quantity, shoppingItem.unit)}.`,
      };
    }

    const mergeResult: MergePantryQuantityResult = combineKnownPantryQuantities(existing.quantity, {
      value: shoppingItem.quantity,
      unit: shoppingItem.unit,
    });

    if (!mergeResult.ok) {
      return {
        shoppingItem,
        existingPantryItem: existing,
        status: 'incompatible_units',
        proposedQuantity: {
          state: 'known',
          value: shoppingItem.quantity,
          unit: shoppingItem.unit,
        },
        message: `Stock actuel (${formatQtyText(existing.quantity.value, existing.quantity.unit)}) et achat (${formatQtyText(shoppingItem.quantity, shoppingItem.unit)}) incompatibles : non fusionnés automatiquement.`,
      };
    }

    const merged = mergeResult.merged;
    const summaryText =
      merged.state === 'known'
        ? `${formatQtyText(existing.quantity.value, existing.quantity.unit)} + ${formatQtyText(shoppingItem.quantity, shoppingItem.unit)} = ${formatQtyText(merged.value, merged.unit)}`
        : 'Mise à jour du stock.';

    return {
      shoppingItem,
      existingPantryItem: existing,
      status: 'combine_compatible',
      proposedQuantity: merged,
      message: summaryText,
    };
  });
}

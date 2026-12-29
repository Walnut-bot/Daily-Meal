import type { PantryItem } from '../entities/pantry-item';
import type { MealPlan, MealPlanEntry, MealType } from '../entities/planning';
import type { Difficulty, Recipe } from '../entities/recipe';
import type { RecommendationCategory } from '../entities/recommendation';
import { evaluateRecipeAgainstPantry } from './recommendation-engine';
import { areUnitsCompatible, convertQuantity } from './unit-conversion';
import { formatLocalIsoDate, type WeekDayInfo } from './week-dates';

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  lunch: 'Déjeuner',
  dinner: 'Dîner',
};

export interface AutoPlanPreferences {
  defaultServings: number;
  maxTotalTimeMinutes?: number | null | undefined;
  difficulty?: Difficulty | null | undefined;
  prioritizeExpiring?: boolean | undefined;
  onlyAvailableStock?: boolean | undefined;
  mealTypes?: readonly MealType[] | undefined;
  overwriteExisting?: boolean | undefined;
}

export interface AutoPlanSlotSuggestion {
  mealDate: string;
  mealType: MealType;
  recipeId: string;
  recipeTitle: string;
  servings: number;
  feasibility: RecommendationCategory;
  matchScore: number;
  missingMandatoryCount: number;
  expiringIngredientsUsedCount: number;
  explanation: string;
}

export interface AutoPlanResult {
  suggestions: AutoPlanSlotSuggestion[];
  isFullyFeasible: boolean;
  readyCount: number;
  almostReadyCount: number;
  needsShoppingCount: number;
  unfilledSlotCount: number;
  warningMessage: string | null;
}

function roundQty(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

function parseIsoDateUtcMs(isoDate: string): number | null {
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

function shiftIsoDateDays(isoDate: string, deltaDays: number): string {
  const ms = parseIsoDateUtcMs(isoDate);
  if (ms === null) return isoDate;
  const dt = new Date(ms + deltaDays * 86_400_000);
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function diffDaysBetweenIsoDates(startIso: string, endIso: string): number {
  const s = parseIsoDateUtcMs(startIso);
  const e = parseIsoDateUtcMs(endIso);
  if (s === null || e === null) return 0;
  return Math.round((e - s) / 86_400_000);
}

/**
 * Retourne le planning correspondant exactement à une semaine (lundi -> dimanche).
 */
export function findPlanForWeek(
  plans: readonly MealPlan[],
  startDate: string,
  endDate: string,
): MealPlan | null {
  return plans.find((p) => p.startDate === startDate && p.endDate === endDate) ?? null;
}

/**
 * Liste les autres plannings existants (réutilisables), du plus récent au plus ancien.
 */
export function getReusablePlans(plans: readonly MealPlan[], excludeStartDate: string): MealPlan[] {
  return plans
    .filter((p) => p.startDate !== excludeStartDate)
    .sort((a, b) => b.startDate.localeCompare(a.startDate));
}

export interface DaySlotGroup {
  isoDate: string;
  lunch: MealPlanEntry[];
  dinner: MealPlanEntry[];
}

export function groupEntriesByDayAndType(
  entries: readonly MealPlanEntry[],
  weekDays: readonly WeekDayInfo[],
): DaySlotGroup[] {
  const byDate = new Map<string, { lunch: MealPlanEntry[]; dinner: MealPlanEntry[] }>();
  for (const day of weekDays) {
    byDate.set(day.isoDate, { lunch: [], dinner: [] });
  }

  for (const entry of entries) {
    const slot = byDate.get(entry.mealDate);
    if (!slot) continue;
    if (entry.mealType === 'lunch') {
      slot.lunch.push(entry);
    } else {
      slot.dinner.push(entry);
    }
  }

  return weekDays.map((day) => {
    const slot = byDate.get(day.isoDate) ?? { lunch: [], dinner: [] };
    return {
      isoDate: day.isoDate,
      lunch: slot.lunch,
      dinner: slot.dinner,
    };
  });
}

export function formatDefaultWeekPlanName(weekRangeLabel: string): string {
  return weekRangeLabel.trim() ? `Semaine du ${weekRangeLabel}` : 'Planning hebdomadaire';
}

/**
 * Clone le stock en déduisant uniquement les quantités connues et compatibles
 * consommées par une recette assignée dans le planning automatique.
 * Les stocks à quantité inconnue ou unité incompatible ne sont pas décrémentés.
 */
function cloneAndConsumeVirtualPantry(
  virtualPantry: readonly PantryItem[],
  recipe: Recipe,
  targetServings: number,
): PantryItem[] {
  const baseServings = recipe.servings && recipe.servings > 0 ? recipe.servings : 1;
  const scaleFactor = targetServings > 0 ? targetServings / baseServings : 1;

  // On traite chaque ingrédient séquentiellement sur une copie mutable
  const next = virtualPantry.map((item) => ({ ...item }));

  for (const ri of recipe.ingredients) {
    if (ri.isOptional || ri.quantity === null || ri.unit === null) continue;
    const itemIndex = next.findIndex((p) => p.ingredientId === ri.ingredientId);
    if (itemIndex === -1) continue;

    const current = next[itemIndex];
    if (!current || current.quantity.state !== 'known') continue;

    if (!areUnitsCompatible(ri.unit, current.quantity.unit)) continue;
    const neededInStockUnit = convertQuantity(
      ri.quantity * scaleFactor,
      ri.unit,
      current.quantity.unit,
    );
    if (neededInStockUnit === null) continue;

    const remaining = roundQty(current.quantity.value - neededInStockUnit);
    if (remaining <= 0) {
      next[itemIndex] = {
        ...current,
        quantity: { state: 'depleted' },
      };
    } else {
      next[itemIndex] = {
        ...current,
        quantity: {
          state: 'known',
          value: remaining,
          unit: current.quantity.unit,
        },
      };
    }
  }

  return next;
}

const FEASIBILITY_BASE_SCORE: Record<RecommendationCategory, number> = {
  ready: 300,
  almost_ready: 160,
  needs_shopping: 40,
};

/**
 * Planification automatique déterministe (Phase 9) :
 * - exclut systématiquement les brouillons (`isDraft === true`) et les recettes supprimées ;
 * - respecte durée max, difficulté et nombre de portions ;
 * - tient compte de la consommation cumulée du stock (conversions d'unités compatibles) ;
 * - favorise la variété (pénalise les répétitions et évite deux repas consécutifs identiques) ;
 * - ne prétend JAMAIS qu'un planning est réalisable si un ingrédient est manquant, inconnu ou incompatible.
 */
export function generateAutoMealPlan(params: {
  recipes: readonly Recipe[];
  pantryItems: readonly PantryItem[];
  targetDates: readonly string[];
  existingEntries: readonly MealPlanEntry[];
  preferences: AutoPlanPreferences;
  referenceIsoDate?: string | undefined;
}): AutoPlanResult {
  const referenceIsoDate = params.referenceIsoDate ?? formatLocalIsoDate(new Date());
  const defaultServings = Math.max(1, Math.round(params.preferences.defaultServings));
  const maxTime = params.preferences.maxTotalTimeMinutes ?? null;
  const targetDifficulty = params.preferences.difficulty ?? null;
  const prioritizeExpiring = params.preferences.prioritizeExpiring ?? true;
  const onlyAvailableStock = params.preferences.onlyAvailableStock ?? false;
  const mealTypes = params.preferences.mealTypes ?? (['lunch', 'dinner'] as const);
  const overwriteExisting = params.preferences.overwriteExisting ?? false;

  const eligibleRecipes = params.recipes.filter((recipe) => {
    if (recipe.isDraft || recipe.deletedAt !== null) return false;
    if (targetDifficulty !== null && recipe.difficulty !== targetDifficulty) return false;

    if (maxTime !== null) {
      const totalMinutes =
        recipe.preparationTimeMinutes !== null || recipe.cookingTimeMinutes !== null
          ? (recipe.preparationTimeMinutes ?? 0) + (recipe.cookingTimeMinutes ?? 0)
          : null;
      if (totalMinutes === null || totalMinutes <= 0 || totalMinutes > maxTime) {
        return false;
      }
    }

    return true;
  });

  // État initial de variété à partir des repas déjà planifiés sur la semaine
  const occupiedKeys = new Set<string>();
  const usageCounts = new Map<string, number>();
  const lastUsedSlotIndex = new Map<string, number>();

  const slotIndexByKey = new Map<string, number>();
  const orderedSlots: { mealDate: string; mealType: MealType; slotIndex: number }[] = [];

  params.targetDates.forEach((mealDate) => {
    mealTypes.forEach((mealType) => {
      const key = `${mealDate}|${mealType}`;
      const slotIndex = orderedSlots.length;
      slotIndexByKey.set(key, slotIndex);
      orderedSlots.push({ mealDate, mealType, slotIndex });
    });
  });

  // Consommer le stock virtuel des repas déjà conservés pour rester honnête sur la disponibilité réelle
  let virtualPantry: PantryItem[] = params.pantryItems.map((p) => ({ ...p }));
  const recipeById = new Map<string, Recipe>();
  for (const r of params.recipes) {
    recipeById.set(r.id, r);
  }

  if (!overwriteExisting) {
    for (const entry of params.existingEntries) {
      const key = `${entry.mealDate}|${entry.mealType}`;
      occupiedKeys.add(key);
      usageCounts.set(entry.recipeId, (usageCounts.get(entry.recipeId) ?? 0) + 1);
      const slotIdx = slotIndexByKey.get(key);
      if (slotIdx !== undefined) {
        const prev = lastUsedSlotIndex.get(entry.recipeId);
        if (prev === undefined || slotIdx > prev) {
          lastUsedSlotIndex.set(entry.recipeId, slotIdx);
        }
      }
      const existingRecipe = recipeById.get(entry.recipeId);
      if (existingRecipe && !existingRecipe.isDraft && existingRecipe.deletedAt === null) {
        virtualPantry = cloneAndConsumeVirtualPantry(virtualPantry, existingRecipe, entry.servings);
      }
    }
  }

  const slotsToFill = orderedSlots.filter(
    (slot) => overwriteExisting || !occupiedKeys.has(`${slot.mealDate}|${slot.mealType}`),
  );

  if (slotsToFill.length === 0) {
    return {
      suggestions: [],
      isFullyFeasible: true,
      readyCount: 0,
      almostReadyCount: 0,
      needsShoppingCount: 0,
      unfilledSlotCount: 0,
      warningMessage: 'Tous les créneaux de cette semaine sont déjà planifiés.',
    };
  }

  if (eligibleRecipes.length === 0) {
    return {
      suggestions: [],
      isFullyFeasible: false,
      readyCount: 0,
      almostReadyCount: 0,
      needsShoppingCount: 0,
      unfilledSlotCount: slotsToFill.length,
      warningMessage:
        'Aucune recette publiée ne correspond à vos critères (temps, difficulté). Assouplissez les filtres ou publiez une recette.',
    };
  }

  const suggestions: AutoPlanSlotSuggestion[] = [];
  let readyCount = 0;
  let almostReadyCount = 0;
  let needsShoppingCount = 0;
  let unfilledSlotCount = 0;
  let lastPickedRecipeId: string | null = null;

  for (const slot of slotsToFill) {
    const scoredCandidates = eligibleRecipes
      .map((recipe) => {
        const evaluation = evaluateRecipeAgainstPantry(recipe, virtualPantry, {
          targetServings: defaultServings,
          referenceIsoDate,
        });
        if (!evaluation) return null;

        if (onlyAvailableStock && evaluation.category !== 'ready') {
          return null;
        }

        const usedCount = usageCounts.get(recipe.id) ?? 0;
        const lastIdx = lastUsedSlotIndex.get(recipe.id);
        const distance = lastIdx === undefined ? 99 : Math.abs(slot.slotIndex - lastIdx);

        // Score combinant faisabilité réelle, anti-gaspillage et variété
        let score = FEASIBILITY_BASE_SCORE[evaluation.category] + evaluation.matchScore;

        if (prioritizeExpiring) {
          score += evaluation.expiringIngredientsUsedCount * 28;
        }

        // Pénalité forte sur la répétition afin de faire tourner tout le catalogue
        score -= usedCount * 85;

        // Pénalité très forte sur la répétition consécutive ou le même jour
        if (lastPickedRecipeId === recipe.id && eligibleRecipes.length > 1) {
          score -= 500;
        } else if (distance <= 1) {
          score -= 220;
        } else if (distance <= 3) {
          score -= 90;
        }

        // Légère préférence pour les plats plus rapides si égalité
        if (evaluation.totalTimeMinutes !== null) {
          score -= Math.min(15, evaluation.totalTimeMinutes / 10);
        }

        return { recipe, evaluation, score, usedCount };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    if (scoredCandidates.length === 0) {
      unfilledSlotCount += 1;
      continue;
    }

    scoredCandidates.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.usedCount !== b.usedCount) return a.usedCount - b.usedCount;
      return a.recipe.title.localeCompare(b.recipe.title, 'fr');
    });

    const chosen = scoredCandidates[0];
    if (!chosen) {
      unfilledSlotCount += 1;
      continue;
    }

    if (chosen.evaluation.category === 'ready') readyCount += 1;
    else if (chosen.evaluation.category === 'almost_ready') almostReadyCount += 1;
    else needsShoppingCount += 1;

    usageCounts.set(chosen.recipe.id, (usageCounts.get(chosen.recipe.id) ?? 0) + 1);
    lastUsedSlotIndex.set(chosen.recipe.id, slot.slotIndex);
    lastPickedRecipeId = chosen.recipe.id;

    virtualPantry = cloneAndConsumeVirtualPantry(virtualPantry, chosen.recipe, defaultServings);

    const varietyTag =
      (usageCounts.get(chosen.recipe.id) ?? 1) > 1 ? ' · recette reprise pour compléter' : '';

    suggestions.push({
      mealDate: slot.mealDate,
      mealType: slot.mealType,
      recipeId: chosen.recipe.id,
      recipeTitle: chosen.recipe.title,
      servings: defaultServings,
      feasibility: chosen.evaluation.category,
      matchScore: chosen.evaluation.matchScore,
      missingMandatoryCount: chosen.evaluation.missingMandatoryCount,
      expiringIngredientsUsedCount: chosen.evaluation.expiringIngredientsUsedCount,
      explanation: `${chosen.evaluation.summaryExplanation}${varietyTag}`,
    });
  }

  const isFullyFeasible =
    suggestions.length > 0 &&
    unfilledSlotCount === 0 &&
    almostReadyCount === 0 &&
    needsShoppingCount === 0;

  let warningMessage: string | null = null;
  if (unfilledSlotCount > 0 && onlyAvailableStock) {
    warningMessage = `${unfilledSlotCount} créneau(x) laissé(s) vide(s) car votre stock actuel ne suffit pas pour davantage de repas complets.`;
  } else if (!isFullyFeasible) {
    const partialCount = almostReadyCount + needsShoppingCount;
    warningMessage = `Ce planning n'est pas entièrement réalisable avec le stock actuel : ${partialCount} repas nécessite(nt) des achats ou une vérification des quantités.`;
  }

  return {
    suggestions,
    isFullyFeasible,
    readyCount,
    almostReadyCount,
    needsShoppingCount,
    unfilledSlotCount,
    warningMessage,
  };
}

/**
 * Construit les entrées pour une nouvelle semaine à partir d'un planning précédent,
 * en décalant chaque jour par rapport au lundi source et en écartant les recettes supprimées/brouillons.
 */
export function buildEntriesFromPreviousPlan(params: {
  sourcePlanStartDate: string;
  sourceEntries: readonly MealPlanEntry[];
  targetPlanId: string;
  targetPlanStartDate: string;
  validPublishedRecipeIds: ReadonlySet<string>;
  idFactory: () => string;
  nowIso: string;
}): { entries: MealPlanEntry[]; skippedCount: number } {
  const entries: MealPlanEntry[] = [];
  let skippedCount = 0;

  for (const src of params.sourceEntries) {
    if (!params.validPublishedRecipeIds.has(src.recipeId)) {
      skippedCount += 1;
      continue;
    }

    const offsetDays = diffDaysBetweenIsoDates(params.sourcePlanStartDate, src.mealDate);
    if (offsetDays < 0 || offsetDays > 6) {
      skippedCount += 1;
      continue;
    }

    entries.push({
      id: params.idFactory(),
      mealPlanId: params.targetPlanId,
      recipeId: src.recipeId,
      mealDate: shiftIsoDateDays(params.targetPlanStartDate, offsetDays),
      mealType: src.mealType,
      servings: src.servings,
      createdAt: params.nowIso,
      updatedAt: params.nowIso,
    });
  }

  return { entries, skippedCount };
}

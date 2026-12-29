import type { PantryItem } from '../entities/pantry-item';
import type { Recipe, RecipeIngredient } from '../entities/recipe';
import type {
  IngredientEvaluation,
  RecommendationCategory,
  RecommendationFilters,
  RecipeRecommendation,
} from '../entities/recommendation';
import { UNIT_LABELS } from '../entities/unit';
import { evaluateExpiration } from './pantry-service';
import { areUnitsCompatible, convertQuantity } from './unit-conversion';

function roundQuantity(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

function formatQty(value: number, unitLabel: string): string {
  const formatted = Number.isInteger(value) ? String(value) : String(value).replace('.', ',');
  return `${formatted} ${unitLabel}`;
}

function isPantryItemExpiringSoon(
  pantryItem: PantryItem,
  referenceIsoDate: string,
  expiringWithinDays: number,
): boolean {
  if (pantryItem.quantity.state === 'depleted' || !pantryItem.expirationDate) {
    return false;
  }
  const evaluation = evaluateExpiration(
    pantryItem.expirationDate,
    referenceIsoDate,
    expiringWithinDays,
  );
  return (
    evaluation.urgency === 'expired' ||
    evaluation.urgency === 'expiring_today' ||
    evaluation.urgency === 'expiring_soon'
  );
}

function evaluateSingleIngredient(
  recipeIng: RecipeIngredient,
  scaleFactor: number,
  pantryItem: PantryItem | undefined,
  referenceIsoDate: string,
  expiringWithinDays: number,
): IngredientEvaluation {
  const scaledRequiredQty =
    recipeIng.quantity !== null ? roundQuantity(recipeIng.quantity * scaleFactor) : null;
  const requiredUnit = recipeIng.unit;

  // 1. Ingrédient absent du stock ou marqué épuisé
  if (!pantryItem || pantryItem.quantity.state === 'depleted') {
    if (recipeIng.isOptional) {
      return {
        ingredientId: recipeIng.ingredientId,
        ingredientName: recipeIng.ingredientName,
        isOptional: true,
        requiredQuantity: scaledRequiredQty,
        requiredUnit,
        availableQuantityInRequiredUnit: 0,
        missingQuantityInRequiredUnit: scaledRequiredQty,
        isExpiringSoon: false,
        status: 'optional_missing',
        explanation: `${recipeIng.ingredientName} est facultatif et absent du stock.`,
      };
    }

    const neededText =
      scaledRequiredQty !== null && requiredUnit !== null
        ? ` (${formatQty(scaledRequiredQty, UNIT_LABELS[requiredUnit])} requis)`
        : '';

    return {
      ingredientId: recipeIng.ingredientId,
      ingredientName: recipeIng.ingredientName,
      isOptional: false,
      requiredQuantity: scaledRequiredQty,
      requiredUnit,
      availableQuantityInRequiredUnit: 0,
      missingQuantityInRequiredUnit: scaledRequiredQty,
      isExpiringSoon: false,
      status: 'missing',
      explanation: `${recipeIng.ingredientName} est manquant${neededText}.`,
    };
  }

  const expiringSoon = isPantryItemExpiringSoon(pantryItem, referenceIsoDate, expiringWithinDays);

  // 2. Ingrédient présent en stock mais avec une quantité INCONNUE :
  // Règle absolue Phase 7 : ne jamais considérer une quantité inconnue comme suffisante avec certitude.
  if (pantryItem.quantity.state === 'unknown') {
    return {
      ingredientId: recipeIng.ingredientId,
      ingredientName: recipeIng.ingredientName,
      isOptional: recipeIng.isOptional,
      requiredQuantity: scaledRequiredQty,
      requiredUnit,
      availableQuantityInRequiredUnit: null,
      missingQuantityInRequiredUnit: null,
      isExpiringSoon: expiringSoon,
      status: 'unknown_quantity',
      explanation:
        scaledRequiredQty !== null && requiredUnit !== null
          ? `${recipeIng.ingredientName} est présent en stock, mais sa quantité est inconnue (${formatQty(scaledRequiredQty, UNIT_LABELS[requiredUnit])} requis).`
          : `${recipeIng.ingredientName} est présent en stock (quantité à vérifier).`,
    };
  }

  // 3. Ingrédient présent en quantité CONNUE (`pantryItem.quantity.state === 'known'`)
  const stockQty = pantryItem.quantity.value;
  const stockUnit = pantryItem.quantity.unit;

  // Si la recette ne demande pas de quantité chiffrée ("au goût"), une quantité connue > 0 couvre le besoin
  if (scaledRequiredQty === null || requiredUnit === null) {
    return {
      ingredientId: recipeIng.ingredientId,
      ingredientName: recipeIng.ingredientName,
      isOptional: recipeIng.isOptional,
      requiredQuantity: null,
      requiredUnit: null,
      availableQuantityInRequiredUnit: stockQty,
      missingQuantityInRequiredUnit: 0,
      isExpiringSoon: expiringSoon,
      status: 'available',
      explanation: `${recipeIng.ingredientName} disponible (${formatQty(stockQty, UNIT_LABELS[stockUnit])}).`,
    };
  }

  // Vérification de compatibilité des unités
  if (!areUnitsCompatible(stockUnit, requiredUnit)) {
    return {
      ingredientId: recipeIng.ingredientId,
      ingredientName: recipeIng.ingredientName,
      isOptional: recipeIng.isOptional,
      requiredQuantity: scaledRequiredQty,
      requiredUnit,
      availableQuantityInRequiredUnit: null,
      missingQuantityInRequiredUnit: null,
      isExpiringSoon: expiringSoon,
      status: 'incompatible_unit',
      explanation: `Unité non comparable pour ${recipeIng.ingredientName} : ${formatQty(stockQty, UNIT_LABELS[stockUnit])} en stock pour ${formatQty(scaledRequiredQty, UNIT_LABELS[requiredUnit])} requis.`,
    };
  }

  const convertedAvailable = convertQuantity(stockQty, stockUnit, requiredUnit);
  if (convertedAvailable === null) {
    return {
      ingredientId: recipeIng.ingredientId,
      ingredientName: recipeIng.ingredientName,
      isOptional: recipeIng.isOptional,
      requiredQuantity: scaledRequiredQty,
      requiredUnit,
      availableQuantityInRequiredUnit: null,
      missingQuantityInRequiredUnit: null,
      isExpiringSoon: expiringSoon,
      status: 'incompatible_unit',
      explanation: `Unité non comparable pour ${recipeIng.ingredientName}.`,
    };
  }

  if (convertedAvailable >= scaledRequiredQty) {
    return {
      ingredientId: recipeIng.ingredientId,
      ingredientName: recipeIng.ingredientName,
      isOptional: recipeIng.isOptional,
      requiredQuantity: scaledRequiredQty,
      requiredUnit,
      availableQuantityInRequiredUnit: convertedAvailable,
      missingQuantityInRequiredUnit: 0,
      isExpiringSoon: expiringSoon,
      status: 'available',
      explanation: `${recipeIng.ingredientName} en quantité suffisante (${formatQty(stockQty, UNIT_LABELS[stockUnit])} en stock pour ${formatQty(scaledRequiredQty, UNIT_LABELS[requiredUnit])} requis).`,
    };
  }

  const missingQty = roundQuantity(scaledRequiredQty - convertedAvailable);
  return {
    ingredientId: recipeIng.ingredientId,
    ingredientName: recipeIng.ingredientName,
    isOptional: recipeIng.isOptional,
    requiredQuantity: scaledRequiredQty,
    requiredUnit,
    availableQuantityInRequiredUnit: convertedAvailable,
    missingQuantityInRequiredUnit: missingQty,
    isExpiringSoon: expiringSoon,
    status: 'insufficient',
    explanation: `Quantité insuffisante de ${recipeIng.ingredientName} : ${formatQty(convertedAvailable, UNIT_LABELS[requiredUnit])} sur ${formatQty(scaledRequiredQty, UNIT_LABELS[requiredUnit])} (manque ${formatQty(missingQty, UNIT_LABELS[requiredUnit])}).`,
  };
}

function classifyRecommendationCategory(params: {
  totalMandatoryCount: number;
  availableMandatoryCount: number;
  missingMandatoryCount: number;
  uncertainOrInsufficientMandatoryCount: number;
}): RecommendationCategory {
  const {
    totalMandatoryCount,
    availableMandatoryCount,
    missingMandatoryCount,
    uncertainOrInsufficientMandatoryCount,
  } = params;

  // Catégorie A : tous les ingrédients obligatoires sont disponibles en quantité suffisante vérifiée
  if (missingMandatoryCount === 0 && uncertainOrInsufficientMandatoryCount === 0) {
    return 'ready';
  }

  // Aucun ingrédient obligatoire présent en stock (ni complet, ni partiel, ni quantité inconnue)
  const presentMandatoryCount = availableMandatoryCount + uncertainOrInsufficientMandatoryCount;
  if (presentMandatoryCount === 0 && totalMandatoryCount > 0) {
    return 'needs_shopping';
  }

  // Catégorie B (Presque prêt) :
  // - soit 0 ingrédient absent (tous présents, mais au moins 1 quantité insuffisante/inconnue/unité différente)
  // - soit 1 seul ingrédient obligatoire manquant (avec au moins 1 autre présent)
  // - soit 2 ingrédients manquants sur une recette riche (>= 6 ingrédients obligatoires)
  if (missingMandatoryCount === 0) {
    return 'almost_ready';
  }
  if (missingMandatoryCount === 1 && presentMandatoryCount >= 1) {
    return 'almost_ready';
  }
  if (missingMandatoryCount === 2 && totalMandatoryCount >= 6) {
    return 'almost_ready';
  }

  // Catégorie C : À compléter
  return 'needs_shopping';
}

function computeMatchScore(evaluations: readonly IngredientEvaluation[]): number {
  const mandatory = evaluations.filter((e) => !e.isOptional);
  if (mandatory.length === 0) {
    const optAvail = evaluations.filter((e) => e.status === 'available').length;
    return evaluations.length > 0 ? Math.round((optAvail / evaluations.length) * 100) : 0;
  }

  let points = 0;
  for (const ev of mandatory) {
    if (ev.status === 'available') {
      points += 1;
    } else if (ev.status === 'unknown_quantity' || ev.status === 'incompatible_unit') {
      points += 0.6;
    } else if (
      ev.status === 'insufficient' &&
      ev.availableQuantityInRequiredUnit !== null &&
      ev.requiredQuantity !== null &&
      ev.requiredQuantity > 0
    ) {
      const ratio = Math.min(1, ev.availableQuantityInRequiredUnit / ev.requiredQuantity);
      points += Math.min(0.75, 0.5 * ratio + 0.2);
    }
  }

  return Math.max(0, Math.min(100, Math.round((points / mandatory.length) * 100)));
}

function buildSummaryExplanation(params: {
  category: RecommendationCategory;
  evaluations: readonly IngredientEvaluation[];
  availableMandatoryCount: number;
  totalMandatoryCount: number;
  missingMandatoryCount: number;
  expiringIngredientsUsedCount: number;
}): string {
  const {
    category,
    evaluations,
    availableMandatoryCount,
    totalMandatoryCount,
    missingMandatoryCount,
    expiringIngredientsUsedCount,
  } = params;

  const expiringSuffix =
    expiringIngredientsUsedCount > 0
      ? ` · valorise ${expiringIngredientsUsedCount} produit${expiringIngredientsUsedCount > 1 ? 's' : ''} à consommer vite`
      : '';

  if (category === 'ready') {
    return `Tous les ingrédients obligatoires (${availableMandatoryCount}/${totalMandatoryCount}) sont disponibles en quantité suffisante${expiringSuffix}.`;
  }

  const mandatoryIssues = evaluations.filter((e) => !e.isOptional && e.status !== 'available');

  if (missingMandatoryCount === 0 && mandatoryIssues.length > 0) {
    const names = mandatoryIssues
      .slice(0, 2)
      .map((e) => e.ingredientName)
      .join(', ');
    return `Tous les ingrédients sont présents, mais vérifiez ou complétez la quantité pour : ${names}${expiringSuffix}.`;
  }

  if (missingMandatoryCount === 1) {
    const missingOne = evaluations.find((e) => !e.isOptional && e.status === 'missing');
    return missingOne
      ? `Il ne manque qu'un ingrédient obligatoire : ${missingOne.ingredientName}${expiringSuffix}.`
      : `Il ne manque qu'un ingrédient obligatoire${expiringSuffix}.`;
  }

  return `${availableMandatoryCount}/${totalMandatoryCount} ingrédient(s) obligatoire(s) prêt(s), ${missingMandatoryCount} manquant(s)${expiringSuffix}.`;
}

const CATEGORY_RANK: Record<RecommendationCategory, number> = {
  ready: 0,
  almost_ready: 1,
  needs_shopping: 2,
};

/**
 * Évalue une recette publiée unique vis-à-vis du stock actuel de l'utilisateur.
 * Retourne `null` si la recette est un brouillon (`isDraft`) ou supprimée (`deletedAt`).
 */
export function evaluateRecipeAgainstPantry(
  recipe: Recipe,
  pantryItems: readonly PantryItem[],
  options?: {
    targetServings?: number | null | undefined;
    referenceIsoDate?: string | undefined;
    expiringWithinDays?: number | undefined;
  },
): RecipeRecommendation | null {
  if (recipe.isDraft || recipe.deletedAt !== null) {
    return null;
  }

  const referenceIsoDate = options?.referenceIsoDate ?? '2026-12-28';
  const expiringWithinDays = options?.expiringWithinDays ?? 5;

  const baseServings = recipe.servings && recipe.servings > 0 ? recipe.servings : 1;
  const targetServings =
    options?.targetServings && options.targetServings > 0
      ? options.targetServings
      : recipe.servings;
  const scaleFactor =
    targetServings && recipe.servings && recipe.servings > 0 ? targetServings / baseServings : 1;

  const pantryByIngredientId = new Map<string, PantryItem>();
  for (const item of pantryItems) {
    pantryByIngredientId.set(item.ingredientId, item);
  }

  const evaluations = recipe.ingredients.map((recipeIng) =>
    evaluateSingleIngredient(
      recipeIng,
      scaleFactor,
      pantryByIngredientId.get(recipeIng.ingredientId),
      referenceIsoDate,
      expiringWithinDays,
    ),
  );

  const mandatoryEvaluations = evaluations.filter((e) => !e.isOptional);
  const totalMandatoryCount = mandatoryEvaluations.length;
  const availableMandatoryCount = mandatoryEvaluations.filter(
    (e) => e.status === 'available',
  ).length;
  const missingMandatoryCount = mandatoryEvaluations.filter((e) => e.status === 'missing').length;
  const uncertainOrInsufficientMandatoryCount = mandatoryEvaluations.filter(
    (e) =>
      e.status === 'insufficient' ||
      e.status === 'unknown_quantity' ||
      e.status === 'incompatible_unit',
  ).length;

  const expiringIngredientsUsedCount = evaluations.filter((e) => e.isExpiringSoon).length;

  const category = classifyRecommendationCategory({
    totalMandatoryCount,
    availableMandatoryCount,
    missingMandatoryCount,
    uncertainOrInsufficientMandatoryCount,
  });

  const matchScore = computeMatchScore(evaluations);

  const totalTimeMinutes =
    recipe.preparationTimeMinutes !== null || recipe.cookingTimeMinutes !== null
      ? (recipe.preparationTimeMinutes ?? 0) + (recipe.cookingTimeMinutes ?? 0)
      : null;

  const summaryExplanation = buildSummaryExplanation({
    category,
    evaluations,
    availableMandatoryCount,
    totalMandatoryCount,
    missingMandatoryCount,
    expiringIngredientsUsedCount,
  });

  return {
    recipeId: recipe.id,
    recipeTitle: recipe.title,
    recipeImageUrl: recipe.imageUrl,
    difficulty: recipe.difficulty,
    totalTimeMinutes,
    effectiveServings: targetServings ?? recipe.servings,
    category,
    matchScore,
    evaluations,
    availableMandatoryCount,
    missingMandatoryCount,
    uncertainOrInsufficientMandatoryCount,
    totalMandatoryCount,
    expiringIngredientsUsedCount,
    summaryExplanation,
  };
}

/**
 * Moteur de recommandation déterministe principal (Phase 7) :
 * - utilise exclusivement les recettes personnelles publiées (`isDraft === false`) ;
 * - applique les filtres (durée, difficulté, portions mises à l'échelle, ingrédients requis, anti-gaspillage) ;
 * - classe en Catégorie A (`ready`), B (`almost_ready`) et C (`needs_shopping`).
 */
export function recommendRecipes(
  recipes: readonly Recipe[],
  pantryItems: readonly PantryItem[],
  filters?: RecommendationFilters,
  referenceIsoDate = '2026-12-28',
): RecipeRecommendation[] {
  const expiringWithinDays = filters?.expiringWithinDays ?? 5;
  const maxTime = filters?.maxTotalTimeMinutes ?? null;
  const targetDifficulty = filters?.difficulty ?? null;
  const targetServings = filters?.servings ?? null;
  const requiredIds = filters?.requiredIngredientIds ?? [];

  const results: RecipeRecommendation[] = [];

  for (const recipe of recipes) {
    if (recipe.isDraft || recipe.deletedAt !== null) {
      continue;
    }

    if (targetDifficulty !== null && recipe.difficulty !== targetDifficulty) {
      continue;
    }

    const totalMinutes =
      recipe.preparationTimeMinutes !== null || recipe.cookingTimeMinutes !== null
        ? (recipe.preparationTimeMinutes ?? 0) + (recipe.cookingTimeMinutes ?? 0)
        : null;

    if (maxTime !== null) {
      if (totalMinutes === null || totalMinutes <= 0 || totalMinutes > maxTime) {
        continue;
      }
    }

    if (requiredIds.length > 0) {
      const recipeIngIds = new Set(recipe.ingredients.map((i) => i.ingredientId));
      const hasAllRequired = requiredIds.every((reqId) => recipeIngIds.has(reqId));
      if (!hasAllRequired) {
        continue;
      }
    }

    const recommendation = evaluateRecipeAgainstPantry(recipe, pantryItems, {
      targetServings,
      referenceIsoDate,
      expiringWithinDays,
    });

    if (!recommendation) {
      continue;
    }

    if (
      filters?.onlyUsingExpiringIngredients &&
      recommendation.expiringIngredientsUsedCount === 0
    ) {
      continue;
    }

    if (filters?.onlyWithSomeAvailableStock) {
      const usedFromStockCount = recommendation.evaluations.filter(
        (e) => e.status !== 'missing' && e.status !== 'optional_missing',
      ).length;
      if (usedFromStockCount === 0) {
        continue;
      }
    }

    results.push(recommendation);
  }

  return results.sort((a, b) => {
    const rankDiff = CATEGORY_RANK[a.category] - CATEGORY_RANK[b.category];
    if (rankDiff !== 0) return rankDiff;

    if (b.expiringIngredientsUsedCount !== a.expiringIngredientsUsedCount) {
      return b.expiringIngredientsUsedCount - a.expiringIngredientsUsedCount;
    }

    if (b.matchScore !== a.matchScore) {
      return b.matchScore - a.matchScore;
    }

    if (a.missingMandatoryCount !== b.missingMandatoryCount) {
      return a.missingMandatoryCount - b.missingMandatoryCount;
    }

    const aTime = a.totalTimeMinutes ?? Number.MAX_SAFE_INTEGER;
    const bTime = b.totalTimeMinutes ?? Number.MAX_SAFE_INTEGER;
    if (aTime !== bTime) {
      return aTime - bTime;
    }

    return a.recipeTitle.localeCompare(b.recipeTitle, 'fr');
  });
}

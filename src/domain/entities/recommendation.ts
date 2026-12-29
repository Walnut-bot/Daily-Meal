import type { Difficulty } from './recipe';
import type { MeasurementUnit } from './unit';

/**
 * Catégories définies en Phase 7 :
 * - `ready` (Catégorie A — Prêt à cuisiner) : tous les ingrédients obligatoires sont disponibles en quantité suffisante vérifiée.
 * - `almost_ready` (Catégorie B — Presque prêt) : il manque peu d'ingrédients ou une quantité est incertaine/insuffisante.
 * - `needs_shopping` (Catégorie C — À compléter) : plusieurs ingrédients obligatoires sont manquants.
 */
export type RecommendationCategory = 'ready' | 'almost_ready' | 'needs_shopping';

export const RECOMMENDATION_CATEGORY_LABELS: Record<RecommendationCategory, string> = {
  ready: 'Prêt à cuisiner',
  almost_ready: 'Presque prêt',
  needs_shopping: 'À compléter',
};

export type IngredientMatchStatus =
  | 'available'
  | 'insufficient'
  | 'missing'
  | 'unknown_quantity'
  | 'incompatible_unit'
  | 'optional_missing';

export interface IngredientEvaluation {
  ingredientId: string;
  ingredientName: string;
  isOptional: boolean;
  requiredQuantity: number | null;
  requiredUnit: MeasurementUnit | null;
  availableQuantityInRequiredUnit: number | null;
  missingQuantityInRequiredUnit: number | null;
  isExpiringSoon: boolean;
  status: IngredientMatchStatus;
  explanation: string;
}

export interface RecipeRecommendation {
  recipeId: string;
  recipeTitle: string;
  recipeImageUrl: string | null;
  difficulty: Difficulty | null;
  totalTimeMinutes: number | null;
  effectiveServings: number | null;
  category: RecommendationCategory;
  /** Score normalisé entre 0 et 100 */
  matchScore: number;
  evaluations: IngredientEvaluation[];
  availableMandatoryCount: number;
  missingMandatoryCount: number;
  uncertainOrInsufficientMandatoryCount: number;
  totalMandatoryCount: number;
  expiringIngredientsUsedCount: number;
  summaryExplanation: string;
}

export interface RecommendationFilters {
  maxTotalTimeMinutes?: number | null | undefined;
  difficulty?: Difficulty | null | undefined;
  /** S'il est défini (> 0), met à l'échelle les quantités requises de chaque recette */
  servings?: number | null | undefined;
  requiredIngredientIds?: readonly string[] | undefined;
  /** Ne conserver que les recettes utilisant au moins un ingrédient présent en stock */
  onlyWithSomeAvailableStock?: boolean | undefined;
  /** Ne conserver que les recettes utilisant au moins un ingrédient proche de sa péremption */
  onlyUsingExpiringIngredients?: boolean | undefined;
  /** Seuil en jours pour qualifier un ingrédient de proche de sa péremption (défaut : 5) */
  expiringWithinDays?: number | undefined;
}

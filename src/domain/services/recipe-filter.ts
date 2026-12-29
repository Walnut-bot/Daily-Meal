import type { Recipe } from '../entities/recipe';

export type RecipeQuickFilter = 'all' | 'published' | 'drafts' | 'easy' | 'quick';

export interface RecipeCatalogCriteria {
  quickFilter?: RecipeQuickFilter | undefined;
  searchQuery?: string | undefined;
  ingredientId?: string | null | undefined;
}

export interface RecipeIngredientFacet {
  ingredientId: string;
  ingredientName: string;
  recipeCount: number;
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

/**
 * Vérifie que chaque terme recherché correspond au préfixe d'au moins un mot
 * du texte cible (évite par exemple que la recherche « oeuf » ne remonte « boeuf »).
 */
function matchesQueryTokens(queryTokens: readonly string[], candidateText: string): boolean {
  if (queryTokens.length === 0) return true;
  const candidateWords = tokenizeNormalized(candidateText);
  if (candidateWords.length === 0) return false;

  return queryTokens.every((qToken) => candidateWords.some((word) => word.startsWith(qToken)));
}

/**
 * Filtre et recherche de manière déterministe dans le catalogue personnel de recettes :
 * - recherche par préfixe de mot insensible aux accents/casse sur titre, description et ingrédients ;
 * - filtre rapide (Toutes, Publiées, Brouillons, Faciles, ≤ 30 min) ;
 * - filtre par ingrédient précis (`ingredientId`).
 */
export function filterRecipes(
  recipes: readonly Recipe[],
  criteria: RecipeCatalogCriteria,
): Recipe[] {
  const quickFilter = criteria.quickFilter ?? 'all';
  const queryTokens = tokenizeNormalized(criteria.searchQuery ?? '');
  const targetIngredientId = criteria.ingredientId ?? null;

  return recipes.filter((recipe) => {
    if (recipe.deletedAt !== null) {
      return false;
    }

    if (quickFilter === 'published' && recipe.isDraft) {
      return false;
    }
    if (quickFilter === 'drafts' && !recipe.isDraft) {
      return false;
    }
    if (quickFilter === 'easy' && recipe.difficulty !== 'easy') {
      return false;
    }
    if (quickFilter === 'quick') {
      const prep = recipe.preparationTimeMinutes;
      const cook = recipe.cookingTimeMinutes;
      if (prep === null && cook === null) {
        return false;
      }
      const total = (prep ?? 0) + (cook ?? 0);
      if (total <= 0 || total > 30) {
        return false;
      }
    }

    if (targetIngredientId !== null) {
      const usesIngredient = recipe.ingredients.some(
        (ing) => ing.ingredientId === targetIngredientId,
      );
      if (!usesIngredient) {
        return false;
      }
    }

    if (queryTokens.length > 0) {
      const combinedSearchable = [
        recipe.title,
        recipe.description ?? '',
        ...recipe.ingredients.map((ing) => ing.ingredientName),
      ].join(' ');

      if (!matchesQueryTokens(queryTokens, combinedSearchable)) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Extrait la liste dédupliquée des ingrédients présents dans les recettes de l'utilisateur
 * afin d'alimenter le filtre par ingrédient dans le catalogue.
 */
export function extractDistinctRecipeIngredients(
  recipes: readonly Recipe[],
): RecipeIngredientFacet[] {
  const map = new Map<string, RecipeIngredientFacet>();

  for (const recipe of recipes) {
    if (recipe.deletedAt !== null) continue;
    const seenInRecipe = new Set<string>();

    for (const ing of recipe.ingredients) {
      if (seenInRecipe.has(ing.ingredientId)) continue;
      seenInRecipe.add(ing.ingredientId);

      const existing = map.get(ing.ingredientId);
      if (existing) {
        existing.recipeCount += 1;
      } else {
        map.set(ing.ingredientId, {
          ingredientId: ing.ingredientId,
          ingredientName: ing.ingredientName,
          recipeCount: 1,
        });
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.recipeCount !== a.recipeCount) {
      return b.recipeCount - a.recipeCount;
    }
    return a.ingredientName.localeCompare(b.ingredientName, 'fr');
  });
}

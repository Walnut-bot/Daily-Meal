import { useMemo } from 'react';

import type {
  RecommendationCategory,
  RecommendationFilters,
  RecipeRecommendation,
} from '@/domain/entities/recommendation';
import {
  evaluateRecipeAgainstPantry,
  recommendRecipes,
} from '@/domain/services/recommendation-engine';
import { formatLocalIsoDate } from '@/domain/services/week-dates';
import { useUserPantryQuery } from '@/features/pantry/use-pantry';
import { useRecipeDetailQuery, useUserRecipesQuery } from '@/features/recipes/use-recipes';

export function useRecommendations(filters?: RecommendationFilters) {
  const recipesQuery = useUserRecipesQuery();
  const pantryQuery = useUserPantryQuery();

  const todayIso = useMemo(() => formatLocalIsoDate(new Date()), []);

  const allRecipes = useMemo(() => recipesQuery.data ?? [], [recipesQuery.data]);
  const pantryItems = useMemo(() => pantryQuery.data ?? [], [pantryQuery.data]);

  const publishedRecipeCount = useMemo(
    () => allRecipes.filter((r) => !r.isDraft && r.deletedAt === null).length,
    [allRecipes],
  );

  const availableStockCount = useMemo(
    () => pantryItems.filter((p) => p.quantity.state !== 'depleted').length,
    [pantryItems],
  );

  const recommendations = useMemo(
    () => recommendRecipes(allRecipes, pantryItems, filters, todayIso),
    [allRecipes, filters, pantryItems, todayIso],
  );

  const countsByCategory = useMemo(() => {
    const counts: Record<RecommendationCategory, number> = {
      ready: 0,
      almost_ready: 0,
      needs_shopping: 0,
    };
    for (const rec of recommendations) {
      counts[rec.category] += 1;
    }
    return counts;
  }, [recommendations]);

  return {
    recommendations,
    countsByCategory,
    publishedRecipeCount,
    availableStockCount,
    isLoading: recipesQuery.isLoading || pantryQuery.isLoading,
    error: recipesQuery.error ?? pantryQuery.error,
    refetch: async () => {
      await Promise.all([recipesQuery.refetch(), pantryQuery.refetch()]);
    },
  };
}

export function useSingleRecipeEvaluation(
  recipeId: string | undefined,
  targetServings?: number | null,
): RecipeRecommendation | null {
  const recipeQuery = useRecipeDetailQuery(recipeId);
  const pantryQuery = useUserPantryQuery();
  const todayIso = useMemo(() => formatLocalIsoDate(new Date()), []);

  return useMemo(() => {
    if (!recipeQuery.data) return null;
    return evaluateRecipeAgainstPantry(recipeQuery.data, pantryQuery.data ?? [], {
      targetServings,
      referenceIsoDate: todayIso,
    });
  }, [pantryQuery.data, recipeQuery.data, targetServings, todayIso]);
}

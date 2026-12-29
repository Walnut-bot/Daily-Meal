import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { IngredientCategory } from '@/domain/entities/ingredient';
import type { MeasurementUnit } from '@/domain/entities/unit';
import type { UpsertRecipeInput } from '@/domain/ports/recipe-repository';
import { useAuth } from '@/features/auth/auth-context';
import {
  OfflineIngredientRepository,
  OfflineRecipeRepository,
} from '@/lib/offline/offline-repositories';

export function useRecipeRepositories() {
  return useMemo(
    () => ({
      recipeRepo: new OfflineRecipeRepository(),
      ingredientRepo: new OfflineIngredientRepository(),
    }),
    [],
  );
}

export function useUserRecipesQuery() {
  const { user } = useAuth();
  const { recipeRepo } = useRecipeRepositories();

  return useQuery({
    queryKey: ['recipes', user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      if (!user) return [];
      return recipeRepo.listForUser(user.id, { includeDrafts: true });
    },
  });
}

export function useRecipeDetailQuery(recipeId: string | undefined) {
  const { user } = useAuth();
  const { recipeRepo } = useRecipeRepositories();

  return useQuery({
    queryKey: ['recipes', user?.id, recipeId],
    enabled: Boolean(user?.id && recipeId),
    queryFn: async () => {
      if (!user || !recipeId) return null;
      return recipeRepo.getById(user.id, recipeId);
    },
  });
}

export function useSaveRecipeMutation() {
  const { user } = useAuth();
  const { recipeRepo } = useRecipeRepositories();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: Omit<UpsertRecipeInput, 'userId'>) => {
      if (!user) {
        throw new Error('Session expirée. Veuillez vous reconnecter.');
      }
      return recipeRepo.save({
        ...input,
        userId: user.id,
      });
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['recipes', user?.id] });
      queryClient.setQueryData(['recipes', user?.id, saved.id], saved);
    },
  });
}

export function useDeleteRecipeMutation() {
  const { user } = useAuth();
  const { recipeRepo } = useRecipeRepositories();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (recipeId: string) => {
      if (!user) {
        throw new Error('Session expirée. Veuillez vous reconnecter.');
      }
      await recipeRepo.delete(user.id, recipeId);
      return recipeId;
    },
    onSuccess: async (deletedId) => {
      queryClient.removeQueries({ queryKey: ['recipes', user?.id, deletedId] });
      await queryClient.invalidateQueries({ queryKey: ['recipes', user?.id] });
    },
  });
}

export function useIngredientAutocompleteQuery(searchQuery: string, enabled = true) {
  const { user } = useAuth();
  const { ingredientRepo } = useRecipeRepositories();
  const trimmed = searchQuery.trim();

  return useQuery({
    queryKey: ['ingredients', 'search', user?.id, trimmed],
    enabled: Boolean(user?.id && enabled),
    staleTime: 30_000,
    queryFn: async () => {
      if (!user) return [];
      return ingredientRepo.searchForUser(user.id, trimmed, 35);
    },
  });
}

export function useCreatePersonalIngredientMutation() {
  const { user } = useAuth();
  const { ingredientRepo } = useRecipeRepositories();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: {
      name: string;
      category: IngredientCategory;
      defaultUnit: MeasurementUnit | null;
    }) => {
      if (!user) {
        throw new Error('Session expirée. Veuillez vous reconnecter.');
      }
      return ingredientRepo.createPersonalIngredient({
        userId: user.id,
        name: params.name,
        category: params.category,
        defaultUnit: params.defaultUnit,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['ingredients'] });
    },
  });
}

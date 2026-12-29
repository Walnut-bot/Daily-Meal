import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { EmptyState, ErrorState, LoadingState, ScreenContainer } from '@/components/ui';
import type { UpsertRecipeInput } from '@/domain/ports/recipe-repository';
import { RecipeForm } from '@/features/recipes/components/RecipeForm';
import { useRecipeDetailQuery, useSaveRecipeMutation } from '@/features/recipes/use-recipes';

export default function EditRecipeScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();

  const { data: recipe, isLoading, error, refetch } = useRecipeDetailQuery(id);
  const saveMutation = useSaveRecipeMutation();
  const [submitError, setSubmitError] = useState<string | null>(null);

  if (isLoading) {
    return (
      <ScreenContainer>
        <LoadingState message="Chargement de la recette à modifier..." />
      </ScreenContainer>
    );
  }

  if (error) {
    return (
      <ScreenContainer>
        <ErrorState
          message={error instanceof Error ? error.message : 'Erreur lors du chargement.'}
          onRetry={() => void refetch()}
        />
      </ScreenContainer>
    );
  }

  if (!recipe) {
    return (
      <ScreenContainer>
        <EmptyState
          icon="document-text-outline"
          title="Recette introuvable"
          description="Impossible de modifier une recette inexistante."
          actionLabel="Retour au catalogue"
          onActionPress={() => router.replace('/(tabs)/recipes')}
        />
      </ScreenContainer>
    );
  }

  const handleUpdate = async (payload: Omit<UpsertRecipeInput, 'userId'>) => {
    setSubmitError(null);
    try {
      const updated = await saveMutation.mutateAsync({
        ...payload,
        id: recipe.id,
      });
      router.replace(`/recipes/${updated.id}`);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Impossible de mettre à jour la recette.',
      );
    }
  };

  return (
    <RecipeForm
      initialRecipe={recipe}
      isSubmitting={saveMutation.isPending}
      submitError={submitError}
      onSubmitRecipe={handleUpdate}
    />
  );
}

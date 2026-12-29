import { useRouter } from 'expo-router';
import { useState } from 'react';

import type { UpsertRecipeInput } from '@/domain/ports/recipe-repository';
import { RecipeForm } from '@/features/recipes/components/RecipeForm';
import { useSaveRecipeMutation } from '@/features/recipes/use-recipes';

export default function NewRecipeScreen() {
  const router = useRouter();
  const saveMutation = useSaveRecipeMutation();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleCreate = async (payload: Omit<UpsertRecipeInput, 'userId'>) => {
    setSubmitError(null);
    try {
      const created = await saveMutation.mutateAsync(payload);
      router.replace(`/recipes/${created.id}`);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Impossible d'enregistrer cette recette.",
      );
    }
  };

  return (
    <RecipeForm
      isSubmitting={saveMutation.isPending}
      submitError={submitError}
      onSubmitRecipe={handleCreate}
    />
  );
}

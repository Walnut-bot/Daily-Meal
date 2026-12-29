import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';

import {
  Badge,
  type BadgeTone,
  BannerNotice,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  ScreenContainer,
  SectionHeader,
} from '@/components/ui';
import { DIFFICULTY_LABELS } from '@/domain/entities/recipe';
import {
  type IngredientEvaluation,
  RECOMMENDATION_CATEGORY_LABELS,
  type RecommendationCategory,
} from '@/domain/entities/recommendation';
import { UNIT_LABELS } from '@/domain/entities/unit';
import { useDeleteRecipeMutation, useRecipeDetailQuery } from '@/features/recipes/use-recipes';
import { useSingleRecipeEvaluation } from '@/features/recommendations/use-recommendations';
import { useAppTheme } from '@/theme/use-app-theme';

const CATEGORY_TONE: Record<RecommendationCategory, BadgeTone> = {
  ready: 'ready',
  almost_ready: 'almost',
  needs_shopping: 'missing',
};

export default function RecipeDetailScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { theme } = useAppTheme();

  const { data: recipe, isLoading, error, refetch } = useRecipeDetailQuery(id);
  const deleteMutation = useDeleteRecipeMutation();

  const [customServings, setCustomServings] = useState<number | null>(null);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const activeServings = customServings ?? recipe?.servings ?? null;
  const evaluation = useSingleRecipeEvaluation(id, activeServings);

  const evaluationByIngredientId = new Map<string, IngredientEvaluation>();
  for (const ev of evaluation?.evaluations ?? []) {
    evaluationByIngredientId.set(ev.ingredientId, ev);
  }

  const handleDelete = async () => {
    if (!recipe) return;
    setDeleteError(null);
    try {
      await deleteMutation.mutateAsync(recipe.id);
      router.replace('/(tabs)/recipes');
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Impossible de supprimer cette recette.');
    }
  };

  if (isLoading) {
    return (
      <ScreenContainer>
        <LoadingState message="Chargement de la recette..." />
      </ScreenContainer>
    );
  }

  if (error) {
    return (
      <ScreenContainer>
        <ErrorState
          message={error instanceof Error ? error.message : 'Erreur de chargement.'}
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
          description="Cette recette n'existe plus ou n'appartient pas à votre catalogue personnel."
          actionLabel="Retour à mes recettes"
          actionIcon="arrow-back-outline"
          onActionPress={() => router.replace('/(tabs)/recipes')}
        />
      </ScreenContainer>
    );
  }

  const totalMinutes =
    recipe.preparationTimeMinutes !== null || recipe.cookingTimeMinutes !== null
      ? (recipe.preparationTimeMinutes ?? 0) + (recipe.cookingTimeMinutes ?? 0)
      : null;

  const scaleFactor =
    activeServings && recipe.servings && recipe.servings > 0 ? activeServings / recipe.servings : 1;

  return (
    <ScreenContainer>
      {deleteError ? (
        <View className="mb-4">
          <ErrorState message={deleteError} />
        </View>
      ) : null}

      {recipe.isDraft ? (
        <View className="mb-4">
          <BannerNotice
            tone="warning"
            icon="document-outline"
            title="Recette enregistrée en brouillon"
            message="Complétez et publiez cette recette pour qu'elle soit évaluée par le moteur de recommandation."
          />
        </View>
      ) : null}

      {recipe.imageUrl ? (
        <View className="mb-5 overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-700">
          <Image
            source={{ uri: recipe.imageUrl }}
            accessibilityLabel={`Photo de ${recipe.title}`}
            className="h-52 w-full bg-gray-100 dark:bg-gray-800"
            resizeMode="cover"
          />
        </View>
      ) : null}

      {/* En-tête de la recette */}
      <View className="mb-5">
        <View className="flex-row flex-wrap items-center gap-2">
          {recipe.isDraft ? <Badge label="Brouillon" tone="draft" /> : null}
          {recipe.difficulty ? (
            <Badge label={DIFFICULTY_LABELS[recipe.difficulty]} tone="ready" />
          ) : null}
        </View>

        <Text className="mt-2 text-2xl font-bold text-ink dark:text-white">{recipe.title}</Text>

        {recipe.description ? (
          <Text className="mt-2 text-sm leading-5 text-ink-muted dark:text-gray-300">
            {recipe.description}
          </Text>
        ) : null}

        <Card className="mt-4 flex-row flex-wrap items-center justify-around gap-3 py-3">
          {/* Ajusteur interactif de portions */}
          <View className="items-center">
            <View className="flex-row items-center gap-2">
              {activeServings !== null ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Réduire les portions"
                  disabled={activeServings <= 1}
                  hitSlop={8}
                  onPress={() => setCustomServings(Math.max(1, activeServings - 1))}
                  className="h-7 w-7 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-700"
                >
                  <Ionicons name="remove" size={16} color={theme.textPrimary} />
                </Pressable>
              ) : null}

              <Text className="text-xs font-bold text-ink dark:text-white">
                {activeServings !== null ? `${activeServings} portion(s)` : 'Portions —'}
              </Text>

              {activeServings !== null ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Augmenter les portions"
                  hitSlop={8}
                  onPress={() => setCustomServings(activeServings + 1)}
                  className="h-7 w-7 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-700"
                >
                  <Ionicons name="add" size={16} color={theme.textPrimary} />
                </Pressable>
              ) : null}
            </View>
          </View>

          <View className="items-center">
            <Ionicons name="timer-outline" size={18} color={theme.primary} />
            <Text className="mt-1 text-xs font-bold text-ink dark:text-white">
              {recipe.preparationTimeMinutes !== null
                ? `Prépa ${recipe.preparationTimeMinutes} min`
                : 'Prépa —'}
            </Text>
          </View>

          <View className="items-center">
            <Ionicons name="flame-outline" size={18} color={theme.accent} />
            <Text className="mt-1 text-xs font-bold text-ink dark:text-white">
              {recipe.cookingTimeMinutes !== null
                ? `Cuisson ${recipe.cookingTimeMinutes} min`
                : totalMinutes !== null
                  ? `Total ${totalMinutes} min`
                  : 'Cuisson —'}
            </Text>
          </View>
        </Card>
      </View>

      {/* Diagnostic en direct vis-à-vis de Mon stock */}
      {evaluation ? (
        <Card className="mb-6">
          <View className="flex-row items-center justify-between">
            <Badge
              label={RECOMMENDATION_CATEGORY_LABELS[evaluation.category]}
              tone={CATEGORY_TONE[evaluation.category]}
            />
            <Text className="text-xs font-bold text-brand-dark dark:text-green-300">
              Correspondance : {evaluation.matchScore} %
            </Text>
          </View>
          <Text className="mt-2 text-xs leading-4 text-ink-muted dark:text-gray-300">
            {evaluation.summaryExplanation}
          </Text>
        </Card>
      ) : null}

      {/* Ingrédients & statut stock ligne par ligne */}
      <View className="mb-6">
        <SectionHeader
          title={`Ingrédients (${recipe.ingredients.length})`}
          subtitle={
            activeServings !== null
              ? `Quantités calculées pour ${activeServings} portion${activeServings > 1 ? 's' : ''}`
              : undefined
          }
          actionLabel={customServings !== null ? 'Réinitialiser portions' : undefined}
          onActionPress={customServings !== null ? () => setCustomServings(null) : undefined}
        />
        {recipe.ingredients.length === 0 ? (
          <Card>
            <Text className="text-sm text-ink-muted dark:text-gray-400">
              Aucun ingrédient renseigné dans ce brouillon.
            </Text>
          </Card>
        ) : (
          <Card className="gap-3">
            {recipe.ingredients.map((ing) => {
              const ev = evaluationByIngredientId.get(ing.ingredientId);
              const scaledQty =
                ing.quantity !== null
                  ? Math.round((ing.quantity * scaleFactor + Number.EPSILON) * 1000) / 1000
                  : null;

              const statusIcon =
                ev?.status === 'available'
                  ? 'checkmark-circle'
                  : ev?.status === 'missing'
                    ? 'close-circle'
                    : ev?.status === 'optional_missing'
                      ? 'remove-circle-outline'
                      : 'help-circle';

              const statusColor =
                ev?.status === 'available'
                  ? theme.primary
                  : ev?.status === 'missing'
                    ? theme.danger
                    : ev?.status === 'optional_missing'
                      ? theme.textSecondary
                      : theme.accent;

              return (
                <View
                  key={ing.id}
                  className="border-b border-gray-100 pb-2.5 last:border-b-0 last:pb-0 dark:border-gray-700"
                >
                  <View className="flex-row items-center justify-between">
                    <View className="flex-1 flex-row items-center gap-2 pr-3">
                      {ev ? <Ionicons name={statusIcon} size={16} color={statusColor} /> : null}
                      <Text className="text-sm font-semibold text-ink dark:text-white">
                        {ing.ingredientName}
                      </Text>
                      {ing.isOptional ? <Badge label="Facultatif" tone="neutral" /> : null}
                    </View>
                    <Text className="text-sm font-medium text-brand-dark dark:text-green-300">
                      {scaledQty !== null && ing.unit !== null
                        ? `${scaledQty} ${UNIT_LABELS[ing.unit]}`
                        : 'Au goût'}
                    </Text>
                  </View>

                  {ev && ev.status !== 'available' ? (
                    <Text className="mt-1 pl-6 text-xs text-ink-muted dark:text-gray-400">
                      {ev.explanation}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </Card>
        )}
      </View>

      {/* Étapes de préparation */}
      <View className="mb-8">
        <SectionHeader title={`Préparation (${recipe.instructions.length} étape(s))`} />
        {recipe.instructions.length === 0 ? (
          <Card>
            <Text className="text-sm text-ink-muted dark:text-gray-400">
              Aucune étape rédigée pour le moment.
            </Text>
          </Card>
        ) : (
          <View className="gap-3">
            {recipe.instructions.map((step) => (
              <Card key={step.order}>
                <Badge label={`Étape ${step.order}`} tone="ready" />
                <Text className="mt-2 text-sm leading-5 text-ink dark:text-gray-200">
                  {step.instruction}
                </Text>
              </Card>
            ))}
          </View>
        )}
      </View>

      {/* Actions : Modifier / Supprimer */}
      <View className="gap-3">
        <Button
          label="Modifier la recette"
          icon="create-outline"
          variant="primary"
          fullWidth
          onPress={() => router.push(`/recipes/${recipe.id}/edit`)}
        />

        {!isConfirmingDelete ? (
          <Button
            label="Supprimer cette recette"
            icon="trash-outline"
            variant="outline"
            fullWidth
            onPress={() => setIsConfirmingDelete(true)}
          />
        ) : (
          <Card className="border-red-200 dark:border-red-900">
            <Text className="mb-3 text-xs font-medium text-red-800 dark:text-red-200">
              Confirmez-vous la suppression définitive de « {recipe.title} » ?
            </Text>
            <View className="flex-row gap-3">
              <View className="flex-1">
                <Button
                  label="Annuler"
                  variant="outline"
                  size="sm"
                  fullWidth
                  onPress={() => setIsConfirmingDelete(false)}
                />
              </View>
              <View className="flex-1">
                <Button
                  label="Supprimer"
                  icon="trash-outline"
                  variant="danger"
                  size="sm"
                  fullWidth
                  isLoading={deleteMutation.isPending}
                  onPress={() => void handleDelete()}
                />
              </View>
            </View>
          </Card>
        )}
      </View>
    </ScreenContainer>
  );
}

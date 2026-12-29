import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  FilterChip,
  SearchBar,
} from '@/components/ui';
import type { PantryItem } from '@/domain/entities/pantry-item';
import type { MealPlanEntry, MealType } from '@/domain/entities/planning';
import type { Recipe } from '@/domain/entities/recipe';
import type { RecommendationCategory } from '@/domain/entities/recommendation';
import { MEAL_TYPE_LABELS } from '@/domain/services/planning-service';
import { recommendRecipes } from '@/domain/services/recommendation-engine';
import { filterRecipes } from '@/domain/services/recipe-filter';
import { formatLocalIsoDate } from '@/domain/services/week-dates';
import { useAppTheme } from '@/theme/use-app-theme';

export interface MealSlotPickerTarget {
  mealDate: string;
  dayLabel: string;
  mealType: MealType;
  existingEntry: MealPlanEntry | null;
}

export interface MealSlotPickerModalProps {
  visible: boolean;
  target: MealSlotPickerTarget | null;
  recipes: readonly Recipe[];
  pantryItems: readonly PantryItem[];
  isSubmitting: boolean;
  onClose: () => void;
  onCreateRecipe: () => void;
  onSave: (payload: {
    existingEntryId?: string | undefined;
    mealDate: string;
    mealType: MealType;
    recipeId: string;
    servings: number;
  }) => Promise<void>;
  onDelete?: (entryId: string) => Promise<void>;
}

const CATEGORY_BADGE_MAP: Record<
  RecommendationCategory,
  { label: string; tone: 'ready' | 'almost' | 'missing' }
> = {
  ready: { label: 'Prêt', tone: 'ready' },
  almost_ready: { label: 'Presque prêt', tone: 'almost' },
  needs_shopping: { label: 'À compléter', tone: 'missing' },
};

interface PickerBodyProps {
  target: MealSlotPickerTarget;
  recipes: readonly Recipe[];
  pantryItems: readonly PantryItem[];
  isSubmitting: boolean;
  onClose: () => void;
  onCreateRecipe: () => void;
  onSave: MealSlotPickerModalProps['onSave'];
  onDelete?: MealSlotPickerModalProps['onDelete'];
}

function MealSlotPickerBody({
  target,
  recipes,
  pantryItems,
  isSubmitting,
  onClose,
  onCreateRecipe,
  onSave,
  onDelete,
}: PickerBodyProps) {
  const { theme } = useAppTheme();
  const [mealType, setMealType] = useState<MealType>(target.mealType);
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(
    target.existingEntry?.recipeId ?? null,
  );
  const [servings, setServings] = useState<number>(() => {
    if (target.existingEntry) return target.existingEntry.servings;
    return 2;
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);

  const publishedRecipes = useMemo(
    () => recipes.filter((r) => !r.isDraft && r.deletedAt === null),
    [recipes],
  );

  const todayIso = useMemo(() => formatLocalIsoDate(new Date()), []);

  const recommendationsByRecipeId = useMemo(() => {
    const recs = recommendRecipes(publishedRecipes, pantryItems, { servings }, todayIso);
    return new Map(recs.map((r) => [r.recipeId, r]));
  }, [pantryItems, publishedRecipes, servings, todayIso]);

  const filteredRecipes = useMemo(() => {
    const base = filterRecipes(publishedRecipes, { searchQuery, quickFilter: 'published' });
    return [...base].sort((a, b) => {
      const recA = recommendationsByRecipeId.get(a.id);
      const recB = recommendationsByRecipeId.get(b.id);
      const scoreA = recA?.matchScore ?? 0;
      const scoreB = recB?.matchScore ?? 0;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return a.title.localeCompare(b.title, 'fr');
    });
  }, [publishedRecipes, recommendationsByRecipeId, searchQuery]);

  const handleSelectRecipe = (recipe: Recipe) => {
    setSelectedRecipeId(recipe.id);
    if (!target.existingEntry && recipe.servings && recipe.servings > 0) {
      setServings(recipe.servings);
    }
  };

  const handleConfirm = async () => {
    if (!selectedRecipeId) {
      setSubmitError('Sélectionnez une recette publiée avant de valider.');
      return;
    }
    setSubmitError(null);
    try {
      await onSave({
        existingEntryId: target.existingEntry?.id,
        mealDate: target.mealDate,
        mealType,
        recipeId: selectedRecipeId,
        servings,
      });
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Impossible d'enregistrer ce repas dans le planning.",
      );
    }
  };

  const handleRemove = async () => {
    if (!target.existingEntry || !onDelete) return;
    setSubmitError(null);
    try {
      await onDelete(target.existingEntry.id);
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Impossible de retirer ce repas.');
    }
  };

  return (
    <View className="flex-1">
      <ScrollView
        className="flex-1 px-4 pt-4"
        contentContainerClassName="pb-8"
        keyboardShouldPersistTaps="handled"
      >
        {submitError ? (
          <View className="mb-4">
            <ErrorState message={submitError} />
          </View>
        ) : null}

        {/* Moment du repas & Portions */}
        <Card className="mb-4">
          <Text className="mb-2 text-xs font-semibold uppercase text-ink-muted dark:text-gray-400">
            Moment du repas
          </Text>
          <View className="mb-4 flex-row gap-2">
            <FilterChip
              label="Déjeuner"
              selected={mealType === 'lunch'}
              onPress={() => setMealType('lunch')}
            />
            <FilterChip
              label="Dîner"
              selected={mealType === 'dinner'}
              onPress={() => setMealType('dinner')}
            />
          </View>

          <View className="flex-row items-center justify-between border-t border-gray-100 pt-3 dark:border-gray-700">
            <View>
              <Text className="text-sm font-semibold text-ink dark:text-white">
                Nombre de portions
              </Text>
              <Text className="text-xs text-ink-muted dark:text-gray-400">
                Adapte la liste de courses automatiquement
              </Text>
            </View>
            <View className="flex-row items-center gap-3">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Réduire le nombre de portions"
                onPress={() => setServings((prev) => Math.max(1, prev - 1))}
                className="h-9 w-9 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-700"
              >
                <Ionicons name="remove" size={18} color={theme.textPrimary} />
              </Pressable>
              <Text className="w-6 text-center text-base font-bold text-ink dark:text-white">
                {servings}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Augmenter le nombre de portions"
                onPress={() => setServings((prev) => Math.min(30, prev + 1))}
                className="h-9 w-9 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-700"
              >
                <Ionicons name="add" size={18} color={theme.textPrimary} />
              </Pressable>
            </View>
          </View>
        </Card>

        {/* Recherche parmi les recettes publiées */}
        {publishedRecipes.length === 0 ? (
          <EmptyState
            icon="book-outline"
            title="Aucune recette publiée"
            description="Seules vos recettes publiées (hors brouillons) peuvent être planifiées."
            actionLabel="Créer une recette"
            actionIcon="add-outline"
            onActionPress={() => {
              onClose();
              onCreateRecipe();
            }}
          />
        ) : (
          <View>
            <View className="mb-3">
              <SearchBar
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Rechercher dans mes recettes..."
              />
            </View>

            <View className="gap-2.5">
              {filteredRecipes.map((recipe) => {
                const isSelected = selectedRecipeId === recipe.id;
                const rec = recommendationsByRecipeId.get(recipe.id);
                const badge = rec ? CATEGORY_BADGE_MAP[rec.category] : null;
                const totalTime =
                  recipe.preparationTimeMinutes !== null || recipe.cookingTimeMinutes !== null
                    ? (recipe.preparationTimeMinutes ?? 0) + (recipe.cookingTimeMinutes ?? 0)
                    : null;

                return (
                  <Pressable
                    key={recipe.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => handleSelectRecipe(recipe)}
                  >
                    <Card
                      className={
                        isSelected
                          ? 'border-2 border-brand bg-brand-light/30 dark:border-green-500 dark:bg-green-950/40'
                          : ''
                      }
                    >
                      <View className="flex-row items-center justify-between gap-2">
                        <View className="flex-1">
                          <Text className="text-sm font-bold text-ink dark:text-white">
                            {recipe.title}
                          </Text>
                          <Text className="mt-0.5 text-xs text-ink-muted dark:text-gray-400">
                            {[
                              totalTime ? `${totalTime} min` : null,
                              recipe.servings ? `${recipe.servings} port. de base` : null,
                            ]
                              .filter(Boolean)
                              .join(' · ') || 'Recette personnelle'}
                          </Text>
                        </View>
                        <View className="items-end gap-1.5">
                          {badge ? <Badge label={badge.label} tone={badge.tone} /> : null}
                          {isSelected ? (
                            <Ionicons name="checkmark-circle" size={20} color={theme.primary} />
                          ) : null}
                        </View>
                      </View>
                      {rec ? (
                        <Text
                          className="mt-2 text-xs text-ink-muted dark:text-gray-300"
                          numberOfLines={2}
                        >
                          {rec.summaryExplanation}
                        </Text>
                      ) : null}
                    </Card>
                  </Pressable>
                );
              })}

              {filteredRecipes.length === 0 ? (
                <Text className="py-6 text-center text-sm text-ink-muted dark:text-gray-400">
                  Aucune recette publiée ne correspond à « {searchQuery} ».
                </Text>
              ) : null}
            </View>
          </View>
        )}
      </ScrollView>

      {/* Barre d'actions fixe */}
      <View className="gap-2 border-t border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-800">
        <Button
          label={target.existingEntry ? 'Mettre à jour ce repas' : 'Ajouter au planning'}
          icon="checkmark-circle-outline"
          size="lg"
          fullWidth
          disabled={!selectedRecipeId}
          isLoading={isSubmitting}
          onPress={handleConfirm}
        />
        {target.existingEntry && onDelete ? (
          <Button
            label="Retirer ce repas"
            icon="trash-outline"
            variant="danger"
            fullWidth
            disabled={isSubmitting}
            onPress={handleRemove}
          />
        ) : null}
      </View>
    </View>
  );
}

export function MealSlotPickerModal({
  visible,
  target,
  recipes,
  pantryItems,
  isSubmitting,
  onClose,
  onCreateRecipe,
  onSave,
  onDelete,
}: MealSlotPickerModalProps) {
  const { theme } = useAppTheme();

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView className="flex-1 bg-gray-50 dark:bg-gray-900">
        <View className="flex-row items-center justify-between border-b border-gray-200 bg-white px-4 py-3.5 dark:border-gray-700 dark:bg-gray-800">
          <View className="flex-1 pr-3">
            <Text className="text-lg font-bold text-ink dark:text-white" numberOfLines={1}>
              {target?.existingEntry ? 'Modifier le repas' : 'Planifier un repas'}
            </Text>
            {target ? (
              <Text className="text-xs font-semibold text-brand dark:text-green-400">
                {target.dayLabel} · {MEAL_TYPE_LABELS[target.mealType]}
              </Text>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fermer"
            hitSlop={10}
            onPress={onClose}
            className="h-9 w-9 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-700"
          >
            <Ionicons name="close" size={20} color={theme.textPrimary} />
          </Pressable>
        </View>

        {target ? (
          <MealSlotPickerBody
            key={`${target.mealDate}-${target.mealType}-${target.existingEntry?.id ?? 'new'}`}
            target={target}
            recipes={recipes}
            pantryItems={pantryItems}
            isSubmitting={isSubmitting}
            onClose={onClose}
            onCreateRecipe={onCreateRecipe}
            onSave={onSave}
            onDelete={onDelete}
          />
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

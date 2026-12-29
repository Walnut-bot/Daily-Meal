import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  Badge,
  Button,
  Card,
  ErrorState,
  FilterChip,
  LoadingState,
  SearchBar,
} from '@/components/ui';
import {
  type Ingredient,
  INGREDIENT_CATEGORIES,
  INGREDIENT_CATEGORY_LABELS,
  type IngredientCategory,
} from '@/domain/entities/ingredient';
import { ALL_UNITS, type MeasurementUnit, UNIT_LABELS } from '@/domain/entities/unit';
import { normalizeIngredientName } from '@/domain/services/ingredient-normalizer';
import {
  useCreatePersonalIngredientMutation,
  useIngredientAutocompleteQuery,
} from '@/features/recipes/use-recipes';
import { createPersonalIngredientSchema } from '@/lib/validation/recipe.schema';
import { useAppTheme } from '@/theme/use-app-theme';

export interface IngredientAutocompleteModalProps {
  visible: boolean;
  excludedIngredientIds?: readonly string[] | undefined;
  onClose: () => void;
  onSelectIngredient: (ingredient: Ingredient) => void;
}

export function IngredientAutocompleteModal({
  visible,
  excludedIngredientIds = [],
  onClose,
  onSelectIngredient,
}: IngredientAutocompleteModalProps) {
  const { theme } = useAppTheme();
  const [query, setQuery] = useState('');
  const [isCreatorOpen, setIsCreatorOpen] = useState(false);
  const [newCategory, setNewCategory] = useState<IngredientCategory>('produce');
  const [newDefaultUnit, setNewDefaultUnit] = useState<MeasurementUnit | null>('piece');
  const [creatorError, setCreatorError] = useState<string | null>(null);

  const {
    data: suggestions = [],
    isLoading,
    error,
  } = useIngredientAutocompleteQuery(query, visible);
  const createMutation = useCreatePersonalIngredientMutation();

  const excludedSet = new Set(excludedIngredientIds);
  const normalizedTyped = normalizeIngredientName(query);
  const hasExactMatch =
    normalizedTyped.length > 0 &&
    suggestions.some((item) => item.normalizedName === normalizedTyped);

  const handleClose = () => {
    setQuery('');
    setIsCreatorOpen(false);
    setCreatorError(null);
    onClose();
  };

  const handlePick = (ingredient: Ingredient) => {
    onSelectIngredient(ingredient);
    setQuery('');
    setIsCreatorOpen(false);
    setCreatorError(null);
    onClose();
  };

  const handleCreateCustom = async () => {
    setCreatorError(null);
    const parsed = createPersonalIngredientSchema.safeParse({
      name: query,
      category: newCategory,
      defaultUnit: newDefaultUnit,
    });

    if (!parsed.success) {
      setCreatorError(parsed.error.issues[0]?.message ?? 'Données invalides.');
      return;
    }

    try {
      const created = await createMutation.mutateAsync({
        name: parsed.data.name,
        category: parsed.data.category,
        defaultUnit: parsed.data.defaultUnit,
      });
      handlePick(created);
    } catch (err) {
      setCreatorError(
        err instanceof Error ? err.message : 'Impossible de créer cet ingrédient personnel.',
      );
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleClose}>
      <SafeAreaView className="flex-1 bg-gray-50 dark:bg-gray-900">
        {/* En-tête de la modale */}
        <View className="flex-row items-center justify-between border-b border-gray-200 bg-white px-4 py-3.5 dark:border-gray-700 dark:bg-gray-800">
          <Text className="text-lg font-bold text-ink dark:text-white">Choisir un ingrédient</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fermer la sélection d'ingrédient"
            hitSlop={10}
            onPress={handleClose}
            className="h-9 w-9 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-700"
          >
            <Ionicons name="close" size={20} color={theme.textPrimary} />
          </Pressable>
        </View>

        <View className="px-4 pt-4">
          <SearchBar
            value={query}
            onChangeText={(text) => {
              setQuery(text);
              setCreatorError(null);
            }}
            placeholder="Ex. Tomate, œuf, lait de coco, épice..."
          />
        </View>

        <ScrollView
          className="flex-1 px-4 pt-4"
          contentContainerClassName="pb-10"
          keyboardShouldPersistTaps="handled"
        >
          {/* Option de création à la volée d'un ingrédient personnel */}
          {query.trim().length >= 2 && !hasExactMatch ? (
            <Card className="mb-4 border-brand/40 dark:border-green-700">
              <View className="flex-row items-center justify-between">
                <View className="flex-1 pr-3">
                  <Text className="text-sm font-bold text-ink dark:text-white">
                    « {query.trim()} » n&apos;est pas dans la liste ?
                  </Text>
                  <Text className="mt-0.5 text-xs text-ink-muted dark:text-gray-400">
                    Ajoutez-le à vos ingrédients personnels en un geste.
                  </Text>
                </View>
                {!isCreatorOpen ? (
                  <Button
                    label="Créer"
                    icon="add-outline"
                    size="sm"
                    variant="secondary"
                    onPress={() => setIsCreatorOpen(true)}
                  />
                ) : null}
              </View>

              {isCreatorOpen ? (
                <View className="mt-4 border-t border-gray-200 pt-3 dark:border-gray-700">
                  {creatorError ? (
                    <Text className="mb-2 text-xs font-medium text-red-600 dark:text-red-400">
                      {creatorError}
                    </Text>
                  ) : null}

                  <Text className="mb-2 text-xs font-semibold text-ink dark:text-gray-200">
                    Catégorie
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerClassName="gap-2 pb-3"
                  >
                    {INGREDIENT_CATEGORIES.map((cat) => (
                      <FilterChip
                        key={cat}
                        label={INGREDIENT_CATEGORY_LABELS[cat]}
                        selected={newCategory === cat}
                        onPress={() => setNewCategory(cat)}
                      />
                    ))}
                  </ScrollView>

                  <Text className="mb-2 text-xs font-semibold text-ink dark:text-gray-200">
                    Unité par défaut
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerClassName="gap-2 pb-4"
                  >
                    <FilterChip
                      label="Aucune"
                      selected={newDefaultUnit === null}
                      onPress={() => setNewDefaultUnit(null)}
                    />
                    {ALL_UNITS.map((unit) => (
                      <FilterChip
                        key={unit}
                        label={UNIT_LABELS[unit]}
                        selected={newDefaultUnit === unit}
                        onPress={() => setNewDefaultUnit(unit)}
                      />
                    ))}
                  </ScrollView>

                  <Button
                    label={`Enregistrer « ${query.trim()} »`}
                    icon="checkmark-outline"
                    size="sm"
                    fullWidth
                    isLoading={createMutation.isPending}
                    onPress={() => void handleCreateCustom()}
                  />
                </View>
              ) : null}
            </Card>
          ) : null}

          {isLoading ? (
            <LoadingState message="Recherche des ingrédients..." />
          ) : error ? (
            <ErrorState
              message={
                error instanceof Error ? error.message : 'Erreur lors du chargement du catalogue.'
              }
            />
          ) : (
            <View className="gap-2">
              {suggestions.map((item) => {
                const isAlreadyAdded = excludedSet.has(item.id);
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Sélectionner ${item.name}`}
                    disabled={isAlreadyAdded}
                    onPress={() => handlePick(item)}
                    className={`flex-row items-center justify-between rounded-xl border bg-white px-4 py-3 dark:bg-gray-800 ${
                      isAlreadyAdded
                        ? 'border-gray-200 opacity-50 dark:border-gray-700'
                        : 'border-gray-200 active:bg-brand-light/40 dark:border-gray-700 dark:active:bg-gray-700'
                    }`}
                  >
                    <View className="flex-1 pr-3">
                      <View className="flex-row items-center gap-2">
                        <Text className="text-sm font-bold text-ink dark:text-white">
                          {item.name}
                        </Text>
                        {item.userId !== null ? <Badge label="Personnel" tone="ready" /> : null}
                      </View>
                      <Text className="mt-0.5 text-xs text-ink-muted dark:text-gray-400">
                        {INGREDIENT_CATEGORY_LABELS[item.category]}
                        {item.defaultUnit ? ` · Unité : ${UNIT_LABELS[item.defaultUnit]}` : ''}
                      </Text>
                    </View>

                    {isAlreadyAdded ? (
                      <Badge label="Déjà ajouté" tone="neutral" />
                    ) : (
                      <Ionicons name="add-circle-outline" size={22} color={theme.primary} />
                    )}
                  </Pressable>
                );
              })}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { Image, Pressable, Text, View } from 'react-native';

import { Badge } from '@/components/ui';
import { DIFFICULTY_LABELS, type Recipe } from '@/domain/entities/recipe';
import { useAppTheme } from '@/theme/use-app-theme';

export interface RecipeCardProps {
  recipe: Recipe;
  onPress: () => void;
}

function RecipeCardBase({ recipe, onPress }: RecipeCardProps) {
  const { theme } = useAppTheme();

  const totalMinutes =
    recipe.preparationTimeMinutes !== null || recipe.cookingTimeMinutes !== null
      ? (recipe.preparationTimeMinutes ?? 0) + (recipe.cookingTimeMinutes ?? 0)
      : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ouvrir la recette ${recipe.title}`}
      onPress={onPress}
      className="overflow-hidden rounded-2xl border border-gray-200 bg-white active:opacity-90 dark:border-gray-700 dark:bg-gray-800"
    >
      {recipe.imageUrl ? (
        <Image
          source={{ uri: recipe.imageUrl }}
          accessibilityLabel={`Photo de ${recipe.title}`}
          className="h-40 w-full bg-gray-100 dark:bg-gray-700"
          resizeMode="cover"
        />
      ) : null}

      <View className="p-4">
        <View className="flex-row items-start justify-between gap-2">
          <Text className="flex-1 text-base font-bold text-ink dark:text-white" numberOfLines={2}>
            {recipe.title}
          </Text>
          {recipe.isDraft ? (
            <Badge label="Brouillon" tone="draft" />
          ) : recipe.difficulty ? (
            <Badge label={DIFFICULTY_LABELS[recipe.difficulty]} tone="ready" />
          ) : null}
        </View>

        {recipe.description ? (
          <Text
            className="mt-1.5 text-xs leading-4 text-ink-muted dark:text-gray-400"
            numberOfLines={2}
          >
            {recipe.description}
          </Text>
        ) : null}

        <View className="mt-3 flex-row flex-wrap items-center gap-4">
          {totalMinutes !== null && totalMinutes > 0 ? (
            <View className="flex-row items-center gap-1">
              <Ionicons name="time-outline" size={14} color={theme.textSecondary} />
              <Text className="text-xs font-medium text-ink-muted dark:text-gray-300">
                {totalMinutes} min
              </Text>
            </View>
          ) : null}

          {recipe.servings !== null ? (
            <View className="flex-row items-center gap-1">
              <Ionicons name="people-outline" size={14} color={theme.textSecondary} />
              <Text className="text-xs font-medium text-ink-muted dark:text-gray-300">
                {recipe.servings} portion{recipe.servings > 1 ? 's' : ''}
              </Text>
            </View>
          ) : null}

          <View className="flex-row items-center gap-1">
            <Ionicons name="nutrition-outline" size={14} color={theme.textSecondary} />
            <Text className="text-xs font-medium text-ink-muted dark:text-gray-300">
              {recipe.ingredients.length} ingrédient{recipe.ingredients.length > 1 ? 's' : ''}
            </Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

export const RecipeCard = memo(RecipeCardBase);

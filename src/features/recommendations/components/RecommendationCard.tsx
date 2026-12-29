import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { Image, Pressable, Text, View } from 'react-native';

import { Badge, type BadgeTone } from '@/components/ui';
import { DIFFICULTY_LABELS } from '@/domain/entities/recipe';
import {
  RECOMMENDATION_CATEGORY_LABELS,
  type RecommendationCategory,
  type RecipeRecommendation,
} from '@/domain/entities/recommendation';
import { UNIT_LABELS } from '@/domain/entities/unit';
import { useAppTheme } from '@/theme/use-app-theme';

export interface RecommendationCardProps {
  recommendation: RecipeRecommendation;
  onPress: () => void;
}

const CATEGORY_TONE: Record<RecommendationCategory, BadgeTone> = {
  ready: 'ready',
  almost_ready: 'almost',
  needs_shopping: 'missing',
};

function RecommendationCardBase({ recommendation, onPress }: RecommendationCardProps) {
  const { theme } = useAppTheme();

  const missingOrAttentionItems = recommendation.evaluations.filter(
    (ev) => !ev.isOptional && ev.status !== 'available',
  );

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ouvrir la recommandation ${recommendation.recipeTitle}`}
      onPress={onPress}
      className="overflow-hidden rounded-2xl border border-gray-200 bg-white active:opacity-90 dark:border-gray-700 dark:bg-gray-800"
    >
      {recommendation.recipeImageUrl ? (
        <Image
          source={{ uri: recommendation.recipeImageUrl }}
          accessibilityLabel={`Photo de ${recommendation.recipeTitle}`}
          className="h-36 w-full bg-gray-100 dark:bg-gray-700"
          resizeMode="cover"
        />
      ) : null}

      <View className="p-4">
        {/* Ligne de badges : Catégorie A/B/C + Score % + Anti-gaspillage */}
        <View className="mb-2 flex-row flex-wrap items-center justify-between gap-2">
          <View className="flex-row flex-wrap items-center gap-2">
            <Badge
              label={RECOMMENDATION_CATEGORY_LABELS[recommendation.category]}
              tone={CATEGORY_TONE[recommendation.category]}
            />
            {recommendation.expiringIngredientsUsedCount > 0 ? (
              <Badge
                label={`Anti-gaspi (${recommendation.expiringIngredientsUsedCount})`}
                tone="almost"
              />
            ) : null}
          </View>
          <Text className="text-xs font-bold text-brand-dark dark:text-green-300">
            {recommendation.matchScore} %
          </Text>
        </View>

        {/* Titre */}
        <Text className="text-base font-bold text-ink dark:text-white" numberOfLines={2}>
          {recommendation.recipeTitle}
        </Text>

        {/* Explication du moteur */}
        <Text className="mt-1.5 text-xs leading-4 text-ink-muted dark:text-gray-300">
          {recommendation.summaryExplanation}
        </Text>

        {/* Liste compacte des ingrédients manquants ou à vérifier */}
        {missingOrAttentionItems.length > 0 ? (
          <View className="mt-3 gap-1 rounded-xl bg-gray-50 p-2.5 dark:bg-gray-900/70">
            {missingOrAttentionItems.slice(0, 4).map((ev) => {
              const isMissing = ev.status === 'missing';
              const detailSuffix =
                ev.status === 'insufficient' &&
                ev.missingQuantityInRequiredUnit !== null &&
                ev.requiredUnit !== null
                  ? ` (manque ${ev.missingQuantityInRequiredUnit} ${UNIT_LABELS[ev.requiredUnit]})`
                  : ev.status === 'missing' &&
                      ev.requiredQuantity !== null &&
                      ev.requiredUnit !== null
                    ? ` (${ev.requiredQuantity} ${UNIT_LABELS[ev.requiredUnit]})`
                    : ev.status === 'unknown_quantity'
                      ? ' (quantité en stock à vérifier)'
                      : ev.status === 'incompatible_unit'
                        ? ' (unité en stock différente)'
                        : '';

              return (
                <View key={ev.ingredientId} className="flex-row items-center gap-1.5">
                  <Ionicons
                    name={isMissing ? 'close-circle-outline' : 'help-circle-outline'}
                    size={14}
                    color={isMissing ? theme.danger : theme.accent}
                  />
                  <Text className="flex-1 text-xs text-ink dark:text-gray-200" numberOfLines={1}>
                    {ev.ingredientName}
                    <Text className="text-ink-muted dark:text-gray-400">{detailSuffix}</Text>
                  </Text>
                </View>
              );
            })}
            {missingOrAttentionItems.length > 4 ? (
              <Text className="mt-0.5 text-xs font-medium text-ink-muted dark:text-gray-400">
                + {missingOrAttentionItems.length - 4} autre(s) ingrédient(s)
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* Métadonnées de la recette */}
        <View className="mt-3 flex-row flex-wrap items-center gap-4">
          {recommendation.totalTimeMinutes !== null && recommendation.totalTimeMinutes > 0 ? (
            <View className="flex-row items-center gap-1">
              <Ionicons name="time-outline" size={14} color={theme.textSecondary} />
              <Text className="text-xs font-medium text-ink-muted dark:text-gray-300">
                {recommendation.totalTimeMinutes} min
              </Text>
            </View>
          ) : null}

          {recommendation.effectiveServings !== null ? (
            <View className="flex-row items-center gap-1">
              <Ionicons name="people-outline" size={14} color={theme.textSecondary} />
              <Text className="text-xs font-medium text-ink-muted dark:text-gray-300">
                {recommendation.effectiveServings} portion
                {recommendation.effectiveServings > 1 ? 's' : ''}
              </Text>
            </View>
          ) : null}

          {recommendation.difficulty ? (
            <View className="flex-row items-center gap-1">
              <Ionicons name="speedometer-outline" size={14} color={theme.textSecondary} />
              <Text className="text-xs font-medium text-ink-muted dark:text-gray-300">
                {DIFFICULTY_LABELS[recommendation.difficulty]}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

export const RecommendationCard = memo(RecommendationCardBase);

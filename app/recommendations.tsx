import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  FilterChip,
  LoadingState,
  ScreenContainer,
} from '@/components/ui';
import { DIFFICULTY_LABELS, type Difficulty } from '@/domain/entities/recipe';
import type { RecommendationCategory } from '@/domain/entities/recommendation';
import { RecommendationCard } from '@/features/recommendations/components/RecommendationCard';
import { useRecommendations } from '@/features/recommendations/use-recommendations';

const RECOMMENDATIONS_PAGE_SIZE = 15;

const SERVINGS_OPTIONS: readonly (number | null)[] = [null, 1, 2, 4, 6, 8];
const TIME_OPTIONS: readonly { value: number | null; label: string }[] = [
  { value: null, label: 'Toutes durées' },
  { value: 15, label: '≤ 15 min' },
  { value: 30, label: '≤ 30 min' },
  { value: 45, label: '≤ 45 min' },
  { value: 60, label: '≤ 60 min' },
];
const DIFFICULTY_OPTIONS: readonly (Difficulty | null)[] = [null, 'easy', 'medium', 'hard'];

export default function RecommendationsScreen() {
  const router = useRouter();

  const [categoryFilter, setCategoryFilter] = useState<RecommendationCategory | 'all'>('all');
  const [targetServings, setTargetServings] = useState<number | null>(null);
  const [maxTimeMinutes, setMaxTimeMinutes] = useState<number | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null);
  const [onlyExpiring, setOnlyExpiring] = useState(false);
  const [onlyWithStock, setOnlyWithStock] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(RECOMMENDATIONS_PAGE_SIZE);

  const filters = useMemo(
    () => ({
      servings: targetServings,
      maxTotalTimeMinutes: maxTimeMinutes,
      difficulty,
      onlyUsingExpiringIngredients: onlyExpiring,
      onlyWithSomeAvailableStock: onlyWithStock,
    }),
    [difficulty, maxTimeMinutes, onlyExpiring, onlyWithStock, targetServings],
  );

  const { recommendations, countsByCategory, publishedRecipeCount, isLoading, error, refetch } =
    useRecommendations(filters);

  const visibleRecommendations = useMemo(
    () =>
      (categoryFilter === 'all'
        ? recommendations
        : recommendations.filter((rec) => rec.category === categoryFilter)
      ).slice(0, visibleLimit),
    [categoryFilter, recommendations, visibleLimit],
  );
  const filteredTotalCount = useMemo(
    () =>
      categoryFilter === 'all'
        ? recommendations.length
        : recommendations.filter((rec) => rec.category === categoryFilter).length,
    [categoryFilter, recommendations],
  );
  const remainingCount = Math.max(0, filteredTotalCount - visibleRecommendations.length);

  const hasActiveFilters =
    categoryFilter !== 'all' ||
    targetServings !== null ||
    maxTimeMinutes !== null ||
    difficulty !== null ||
    onlyExpiring ||
    onlyWithStock;

  return (
    <ScreenContainer>
      {/* Filtres de catégories A / B / C */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2 pb-3"
      >
        <FilterChip
          label={`Toutes (${recommendations.length})`}
          selected={categoryFilter === 'all'}
          onPress={() => {
            setCategoryFilter('all');
            setVisibleLimit(RECOMMENDATIONS_PAGE_SIZE);
          }}
        />
        <FilterChip
          label={`Prêt à cuisiner (${countsByCategory.ready})`}
          selected={categoryFilter === 'ready'}
          onPress={() => {
            setCategoryFilter('ready');
            setVisibleLimit(RECOMMENDATIONS_PAGE_SIZE);
          }}
        />
        <FilterChip
          label={`Presque prêt (${countsByCategory.almost_ready})`}
          selected={categoryFilter === 'almost_ready'}
          onPress={() => {
            setCategoryFilter('almost_ready');
            setVisibleLimit(RECOMMENDATIONS_PAGE_SIZE);
          }}
        />
        <FilterChip
          label={`À compléter (${countsByCategory.needs_shopping})`}
          selected={categoryFilter === 'needs_shopping'}
          onPress={() => {
            setCategoryFilter('needs_shopping');
            setVisibleLimit(RECOMMENDATIONS_PAGE_SIZE);
          }}
        />
      </ScrollView>

      {/* Panneau de filtres Phase 7 : Portions, Durée, Difficulté, Péremption & Stock */}
      <Card className="mb-4">
        <Text className="mb-1.5 text-xs font-bold text-ink dark:text-gray-200">
          Adapter les quantités au nombre de portions :
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2 pb-3"
        >
          {SERVINGS_OPTIONS.map((opt) => (
            <FilterChip
              key={opt === null ? 'default' : String(opt)}
              label={opt === null ? 'Portions recette' : `${opt} pers.`}
              selected={targetServings === opt}
              onPress={() => setTargetServings(opt)}
            />
          ))}
        </ScrollView>

        <Text className="mb-1.5 text-xs font-bold text-ink dark:text-gray-200">
          Temps total & difficulté :
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2 pb-3"
        >
          {TIME_OPTIONS.map((opt) => (
            <FilterChip
              key={opt.label}
              label={opt.label}
              selected={maxTimeMinutes === opt.value}
              onPress={() => setMaxTimeMinutes(opt.value)}
            />
          ))}
        </ScrollView>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2 pb-3"
        >
          {DIFFICULTY_OPTIONS.map((diff) => (
            <FilterChip
              key={diff ?? 'all-diff'}
              label={diff === null ? 'Toutes difficultés' : DIFFICULTY_LABELS[diff]}
              selected={difficulty === diff}
              onPress={() => setDifficulty(diff)}
            />
          ))}
        </ScrollView>

        <View className="flex-row flex-wrap gap-2">
          <FilterChip
            label="Utilise un produit bientôt périmé"
            selected={onlyExpiring}
            onPress={() => setOnlyExpiring((prev) => !prev)}
          />
          <FilterChip
            label="Avec au moins 1 ingrédient en stock"
            selected={onlyWithStock}
            onPress={() => setOnlyWithStock((prev) => !prev)}
          />
        </View>
      </Card>

      {/* Résultats */}
      {isLoading ? (
        <LoadingState message="Analyse déterministe de votre stock et de vos recettes..." />
      ) : error ? (
        <ErrorState
          message={
            error instanceof Error ? error.message : 'Impossible de calculer les recommandations.'
          }
          onRetry={() => void refetch()}
        />
      ) : publishedRecipeCount === 0 ? (
        <EmptyState
          icon="book-outline"
          title="Aucune recette publiée dans votre catalogue"
          description="Le moteur de recommandation utilise exclusivement vos propres recettes publiées (les brouillons sont ignorés). Publiez votre première recette pour commencer."
          actionLabel="Créer une recette"
          actionIcon="add-circle-outline"
          onActionPress={() => router.push('/recipes/new')}
        />
      ) : visibleRecommendations.length > 0 ? (
        <View className="gap-3">
          {visibleRecommendations.map((rec) => (
            <RecommendationCard
              key={rec.recipeId}
              recommendation={rec}
              onPress={() => router.push(`/recipes/${rec.recipeId}`)}
            />
          ))}
          {remainingCount > 0 ? (
            <Button
              label={`Afficher plus (${remainingCount} restante${remainingCount > 1 ? 's' : ''})`}
              icon="chevron-down-outline"
              variant="secondary"
              fullWidth
              onPress={() => setVisibleLimit((prev) => prev + RECOMMENDATIONS_PAGE_SIZE)}
            />
          ) : null}
        </View>
      ) : hasActiveFilters ? (
        <EmptyState
          icon="options-outline"
          title="Aucune recette ne correspond à ces critères"
          description="Assouplissez vos filtres (catégorie, durée, difficulté ou anti-gaspillage) pour voir les autres propositions."
          actionLabel="Réinitialiser tous les filtres"
          actionIcon="refresh-outline"
          onActionPress={() => {
            setCategoryFilter('all');
            setTargetServings(null);
            setMaxTimeMinutes(null);
            setDifficulty(null);
            setOnlyExpiring(false);
            setOnlyWithStock(false);
            setVisibleLimit(RECOMMENDATIONS_PAGE_SIZE);
          }}
        />
      ) : (
        <EmptyState
          icon="restaurant-outline"
          title="Aucune recommandation disponible"
          description="Ajoutez des ingrédients dans Mon stock pour comparer avec vos recettes."
          actionLabel="Ouvrir mon stock"
          onActionPress={() => router.push('/(tabs)/pantry')}
        />
      )}
    </ScreenContainer>
  );
}

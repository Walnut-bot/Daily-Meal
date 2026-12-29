import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import {
  Button,
  EmptyState,
  ErrorState,
  FilterChip,
  LoadingState,
  ScreenContainer,
  SearchBar,
} from '@/components/ui';
import {
  extractDistinctRecipeIngredients,
  filterRecipes,
  type RecipeQuickFilter,
} from '@/domain/services/recipe-filter';
import { RecipeCard } from '@/features/recipes/components/RecipeCard';
import { useUserRecipesQuery } from '@/features/recipes/use-recipes';

const RECIPES_PAGE_SIZE = 20;

const RECIPE_FILTERS: readonly { id: RecipeQuickFilter; label: string }[] = [
  { id: 'all', label: 'Toutes' },
  { id: 'published', label: 'Publiées' },
  { id: 'drafts', label: 'Brouillons' },
  { id: 'easy', label: 'Faciles' },
  { id: 'quick', label: '≤ 30 min' },
];

export default function RecipesScreen() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<RecipeQuickFilter>('all');
  const [selectedIngredientId, setSelectedIngredientId] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(RECIPES_PAGE_SIZE);

  const { data: recipes = [], isLoading, error, refetch } = useUserRecipesQuery();

  const ingredientFacets = useMemo(() => extractDistinctRecipeIngredients(recipes), [recipes]);

  const filteredRecipes = useMemo(
    () =>
      filterRecipes(recipes, {
        quickFilter: activeFilter,
        searchQuery,
        ingredientId: selectedIngredientId,
      }),
    [activeFilter, recipes, searchQuery, selectedIngredientId],
  );

  const visibleRecipes = useMemo(
    () => filteredRecipes.slice(0, visibleLimit),
    [filteredRecipes, visibleLimit],
  );
  const remainingCount = Math.max(0, filteredRecipes.length - visibleRecipes.length);

  const handleSearchChange = useCallback((value: string) => {
    setSearchQuery(value);
    setVisibleLimit(RECIPES_PAGE_SIZE);
  }, []);

  const handleFilterChange = useCallback((filter: RecipeQuickFilter) => {
    setActiveFilter(filter);
    setVisibleLimit(RECIPES_PAGE_SIZE);
  }, []);

  const handleToggleIngredient = useCallback((ingredientId: string | null) => {
    setSelectedIngredientId((prev) =>
      ingredientId === null ? null : prev === ingredientId ? null : ingredientId,
    );
    setVisibleLimit(RECIPES_PAGE_SIZE);
  }, []);

  const hasActiveCriteria =
    searchQuery.trim().length > 0 || activeFilter !== 'all' || selectedIngredientId !== null;

  return (
    <ScreenContainer>
      {/* En-tête & bouton d'ajout */}
      <View className="mb-4 flex-row items-center justify-between gap-3">
        <View className="flex-1">
          <Text className="text-xl font-bold text-ink dark:text-white">Mon catalogue</Text>
          <Text className="mt-0.5 text-xs text-ink-muted dark:text-gray-400">
            {recipes.length > 0
              ? `${recipes.length} recette${recipes.length > 1 ? 's' : ''} enregistrée${recipes.length > 1 ? 's' : ''}`
              : 'Les recettes que vous connaissez et maîtrisez'}
          </Text>
        </View>
        <Button
          label="Ajouter"
          icon="add-outline"
          size="sm"
          variant="primary"
          onPress={() => router.push('/recipes/new')}
        />
      </View>

      {/* Barre de recherche */}
      <View className="mb-3">
        <SearchBar
          value={searchQuery}
          onChangeText={handleSearchChange}
          placeholder="Rechercher par titre ou ingrédient..."
        />
      </View>

      {/* Filtres rapides */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2 pb-3"
      >
        {RECIPE_FILTERS.map((filter) => (
          <FilterChip
            key={filter.id}
            label={filter.label}
            selected={activeFilter === filter.id}
            onPress={() => handleFilterChange(filter.id)}
          />
        ))}
      </ScrollView>

      {/* Filtre par ingrédient du catalogue personnel */}
      {ingredientFacets.length > 0 ? (
        <View className="mb-3">
          <Text className="mb-1.5 text-xs font-semibold text-ink-muted dark:text-gray-400">
            Filtrer par ingrédient :
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-2 pb-1"
          >
            <FilterChip
              label="Tous les ingrédients"
              selected={selectedIngredientId === null}
              onPress={() => handleToggleIngredient(null)}
            />
            {ingredientFacets.map((facet) => (
              <FilterChip
                key={facet.ingredientId}
                label={`${facet.ingredientName} (${facet.recipeCount})`}
                selected={selectedIngredientId === facet.ingredientId}
                onPress={() => handleToggleIngredient(facet.ingredientId)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* Contenu : chargement, erreur, liste paginée ou état vide */}
      {isLoading ? (
        <LoadingState message="Chargement de vos recettes personnelles..." />
      ) : error ? (
        <ErrorState
          message={
            error instanceof Error ? error.message : 'Impossible de charger votre catalogue.'
          }
          onRetry={() => void refetch()}
        />
      ) : visibleRecipes.length > 0 ? (
        <View className="mt-1 gap-3">
          {visibleRecipes.map((recipe) => (
            <RecipeCard
              key={recipe.id}
              recipe={recipe}
              onPress={() => router.push(`/recipes/${recipe.id}`)}
            />
          ))}
          {remainingCount > 0 ? (
            <Button
              label={`Afficher plus (${remainingCount} restante${remainingCount > 1 ? 's' : ''})`}
              icon="chevron-down-outline"
              variant="secondary"
              fullWidth
              onPress={() => setVisibleLimit((prev) => prev + RECIPES_PAGE_SIZE)}
            />
          ) : null}
        </View>
      ) : hasActiveCriteria ? (
        <EmptyState
          icon="search-outline"
          title="Aucune recette ne correspond à vos filtres"
          description="Réinitialisez la recherche ou changez d'ingrédient filtré pour afficher l'ensemble de votre catalogue."
          actionLabel="Réinitialiser les filtres"
          actionIcon="refresh-outline"
          onActionPress={() => {
            setSearchQuery('');
            setActiveFilter('all');
            setSelectedIngredientId(null);
            setVisibleLimit(RECIPES_PAGE_SIZE);
          }}
        />
      ) : (
        <EmptyState
          icon="book-outline"
          title="Votre catalogue personnel est vide"
          description="Commencez par enregistrer les plats que vous savez préparer. Vous pouvez aussi sauvegarder une recette incomplète comme brouillon."
          actionLabel="Créer ma première recette"
          actionIcon="add-circle-outline"
          onActionPress={() => router.push('/recipes/new')}
        />
      )}
    </ScreenContainer>
  );
}

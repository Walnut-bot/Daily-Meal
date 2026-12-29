import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  FilterChip,
  LoadingState,
  ScreenContainer,
  SearchBar,
} from '@/components/ui';
import {
  type Ingredient,
  INGREDIENT_CATEGORY_LABELS,
  type IngredientCategory,
} from '@/domain/entities/ingredient';
import type { PantryItem } from '@/domain/entities/pantry-item';
import { filterPantryItems, type PantryStatusFilter } from '@/domain/services/pantry-service';
import { formatLocalIsoDate } from '@/domain/services/week-dates';
import { PantryItemCard } from '@/features/pantry/components/PantryItemCard';
import {
  type PantryFormTarget,
  PantryItemFormModal,
} from '@/features/pantry/components/PantryItemFormModal';
import {
  useDeletePantryItemMutation,
  useSavePantryItemMutation,
  useUserPantryQuery,
} from '@/features/pantry/use-pantry';
import { IngredientAutocompleteModal } from '@/features/recipes/components/IngredientAutocompleteModal';

const PANTRY_PAGE_SIZE = 30;

const PANTRY_FILTERS: readonly { id: PantryStatusFilter; label: string }[] = [
  { id: 'all', label: 'Tous' },
  { id: 'expiring', label: 'Péremption proche' },
  { id: 'known', label: 'Quantité connue' },
  { id: 'unknown', label: 'Quantité inconnue' },
  { id: 'depleted', label: 'Épuisés' },
];

export default function PantryScreen() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<PantryStatusFilter>('all');
  const [selectedCategory, setSelectedCategory] = useState<IngredientCategory | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(PANTRY_PAGE_SIZE);

  const [isIngredientPickerOpen, setIsIngredientPickerOpen] = useState(false);
  const [formTarget, setFormTarget] = useState<PantryFormTarget | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: pantryItems = [], isLoading, error, refetch } = useUserPantryQuery();
  const saveMutation = useSavePantryItemMutation();
  const deleteMutation = useDeletePantryItemMutation();

  const todayIso = useMemo(() => formatLocalIsoDate(new Date()), []);

  const availableCount = useMemo(
    () => pantryItems.filter((item) => item.quantity.state !== 'depleted').length,
    [pantryItems],
  );

  const expiringCount = useMemo(
    () => filterPantryItems(pantryItems, { statusFilter: 'expiring' }, todayIso).length,
    [pantryItems, todayIso],
  );

  const depletedCount = useMemo(
    () => pantryItems.filter((item) => item.quantity.state === 'depleted').length,
    [pantryItems],
  );

  const presentCategories = useMemo(() => {
    const set = new Set<IngredientCategory>();
    for (const item of pantryItems) {
      set.add(item.ingredientCategory);
    }
    return Array.from(set);
  }, [pantryItems]);

  const filteredItems = useMemo(
    () =>
      filterPantryItems(
        pantryItems,
        {
          statusFilter: activeFilter,
          category: selectedCategory,
          searchQuery,
        },
        todayIso,
      ),
    [activeFilter, pantryItems, searchQuery, selectedCategory, todayIso],
  );

  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleLimit),
    [filteredItems, visibleLimit],
  );
  const remainingCount = Math.max(0, filteredItems.length - visibleItems.length);

  const handleOpenEdit = useCallback((item: PantryItem) => {
    setFormTarget({
      ingredientId: item.ingredientId,
      ingredientName: item.ingredientName,
      defaultUnit: item.quantity.state === 'known' ? item.quantity.unit : null,
      existingItem: item,
      isDirectEdit: true,
    });
  }, []);

  const handleMarkDepleted = useCallback(
    async (item: PantryItem) => {
      setActionError(null);
      try {
        await saveMutation.mutateAsync({
          ingredientId: item.ingredientId,
          quantity: { state: 'depleted' },
          expirationDate: item.expirationDate,
        });
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : 'Impossible de mettre à jour cet ingrédient.',
        );
      }
    },
    [saveMutation],
  );

  const handleDelete = useCallback(
    async (item: PantryItem) => {
      setActionError(null);
      try {
        await deleteMutation.mutateAsync(item.id);
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : 'Impossible de supprimer cet ingrédient.',
        );
      }
    },
    [deleteMutation],
  );

  const handleSearchChange = useCallback((value: string) => {
    setSearchQuery(value);
    setVisibleLimit(PANTRY_PAGE_SIZE);
  }, []);

  const handleFilterChange = useCallback((filter: PantryStatusFilter) => {
    setActiveFilter(filter);
    setVisibleLimit(PANTRY_PAGE_SIZE);
  }, []);

  const handleToggleCategory = useCallback((cat: IngredientCategory | null) => {
    setSelectedCategory((prev) => (cat === null ? null : prev === cat ? null : cat));
    setVisibleLimit(PANTRY_PAGE_SIZE);
  }, []);

  const hasActiveCriteria =
    searchQuery.trim().length > 0 || activeFilter !== 'all' || selectedCategory !== null;

  const handleIngredientPicked = (ingredient: Ingredient) => {
    const existing = pantryItems.find((p) => p.ingredientId === ingredient.id) ?? null;

    setFormTarget({
      ingredientId: ingredient.id,
      ingredientName: ingredient.name,
      defaultUnit: ingredient.defaultUnit,
      existingItem: existing,
      isDirectEdit: false,
    });
  };

  return (
    <ScreenContainer>
      {/* En-tête unifié : Frigo, congélateur, placards et réserve */}
      <View className="mb-4">
        <Text className="text-xl font-bold text-ink dark:text-white">Mon stock</Text>
        <Text className="mt-0.5 text-xs text-ink-muted dark:text-gray-400">
          Tous vos ingrédients à la maison : frigo, congélateur, placards et réserve
        </Text>

        <View className="mt-4 flex-row gap-3">
          <View className="flex-1">
            <Button
              label="Prendre une photo"
              icon="camera-outline"
              variant="accent"
              fullWidth
              onPress={() => router.push('/scan-stock')}
            />
          </View>
          <View className="flex-1">
            <Button
              label="Ajout manuel"
              icon="add-circle-outline"
              variant="primary"
              fullWidth
              onPress={() => setIsIngredientPickerOpen(true)}
            />
          </View>
        </View>
      </View>

      {actionError ? (
        <View className="mb-4">
          <ErrorState message={actionError} />
        </View>
      ) : null}

      {/* Résumé rapide du stock & bouton vers les recommandations */}
      {pantryItems.length > 0 ? (
        <View className="mb-4 gap-2.5">
          <Card className="flex-row items-center justify-around py-3">
            <View className="items-center">
              <Text className="text-lg font-bold text-brand dark:text-green-400">
                {availableCount}
              </Text>
              <Text className="text-xs text-ink-muted dark:text-gray-400">Disponibles</Text>
            </View>
            <View className="h-8 w-[1px] bg-gray-200 dark:bg-gray-700" />
            <View className="items-center">
              <Text className="text-lg font-bold text-accent dark:text-orange-400">
                {expiringCount}
              </Text>
              <Text className="text-xs text-ink-muted dark:text-gray-400">À utiliser vite</Text>
            </View>
            <View className="h-8 w-[1px] bg-gray-200 dark:bg-gray-700" />
            <View className="items-center">
              <Text className="text-lg font-bold text-ink-muted dark:text-gray-300">
                {depletedCount}
              </Text>
              <Text className="text-xs text-ink-muted dark:text-gray-400">Épuisés</Text>
            </View>
          </Card>

          {availableCount > 0 ? (
            <Button
              label="Que cuisiner avec mon stock actuel ?"
              icon="restaurant-outline"
              variant="secondary"
              size="sm"
              fullWidth
              onPress={() => router.push('/recommendations')}
            />
          ) : null}
        </View>
      ) : null}

      {/* Recherche */}
      <View className="mb-3">
        <SearchBar
          value={searchQuery}
          onChangeText={handleSearchChange}
          placeholder="Rechercher un ingrédient dans votre stock..."
        />
      </View>

      {/* Filtres d'état */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2 pb-3"
      >
        {PANTRY_FILTERS.map((filter) => (
          <FilterChip
            key={filter.id}
            label={filter.label}
            selected={activeFilter === filter.id}
            onPress={() => handleFilterChange(filter.id)}
          />
        ))}
      </ScrollView>

      {/* Filtres par rayon / catégorie lorsque le stock comporte au moins 2 catégories */}
      {presentCategories.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2 pb-3"
        >
          <FilterChip
            label="Tous les rayons"
            selected={selectedCategory === null}
            onPress={() => handleToggleCategory(null)}
          />
          {presentCategories.map((cat) => (
            <FilterChip
              key={cat}
              label={INGREDIENT_CATEGORY_LABELS[cat]}
              selected={selectedCategory === cat}
              onPress={() => handleToggleCategory(cat)}
            />
          ))}
        </ScrollView>
      ) : null}

      {/* Liste paginée ou états */}
      {isLoading ? (
        <LoadingState message="Chargement de votre stock..." />
      ) : error ? (
        <ErrorState
          message={error instanceof Error ? error.message : 'Impossible de charger votre stock.'}
          onRetry={() => void refetch()}
        />
      ) : visibleItems.length > 0 ? (
        <View className="mt-1 gap-3">
          {visibleItems.map((item) => (
            <PantryItemCard
              key={item.id}
              item={item}
              referenceIsoDate={todayIso}
              isBusy={saveMutation.isPending || deleteMutation.isPending}
              onEdit={handleOpenEdit}
              onMarkDepleted={handleMarkDepleted}
              onDelete={handleDelete}
            />
          ))}
          {remainingCount > 0 ? (
            <Button
              label={`Afficher plus (${remainingCount} restant${remainingCount > 1 ? 's' : ''})`}
              icon="chevron-down-outline"
              variant="secondary"
              fullWidth
              onPress={() => setVisibleLimit((prev) => prev + PANTRY_PAGE_SIZE)}
            />
          ) : null}
        </View>
      ) : hasActiveCriteria ? (
        <EmptyState
          icon="search-outline"
          title="Aucun ingrédient trouvé pour ces filtres"
          description="Modifiez votre recherche ou réinitialisez les filtres actifs pour afficher tout votre stock."
          actionLabel="Réinitialiser les filtres"
          actionIcon="refresh-outline"
          onActionPress={() => {
            setSearchQuery('');
            setActiveFilter('all');
            setSelectedCategory(null);
            setVisibleLimit(PANTRY_PAGE_SIZE);
          }}
        />
      ) : (
        <EmptyState
          icon="cube-outline"
          title="Votre stock est vide pour le moment"
          description="Ajoutez ce que vous avez au frigo, au congélateur, dans vos armoires ou en réserve pour déterminer quelles recettes personnelles sont réalisables."
          actionLabel="Ajouter un ingrédient"
          actionIcon="add-outline"
          onActionPress={() => setIsIngredientPickerOpen(true)}
        />
      )}

      {/* Modale 1 : Choix ou création de l'ingrédient */}
      <IngredientAutocompleteModal
        visible={isIngredientPickerOpen}
        onClose={() => setIsIngredientPickerOpen(false)}
        onSelectIngredient={handleIngredientPicked}
      />

      {/* Modale 2 : Saisie de la quantité / unité / date de péremption */}
      <PantryItemFormModal
        visible={formTarget !== null}
        target={formTarget}
        isSubmitting={saveMutation.isPending}
        onClose={() => setFormTarget(null)}
        onSave={async (payload) => {
          await saveMutation.mutateAsync(payload);
        }}
      />
    </ScreenContainer>
  );
}

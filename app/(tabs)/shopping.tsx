import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import {
  Badge,
  BannerNotice,
  Button,
  Card,
  EmptyState,
  ErrorState,
  FilterChip,
  LoadingState,
  ScreenContainer,
} from '@/components/ui';
import { INGREDIENT_CATEGORY_LABELS } from '@/domain/entities/ingredient';
import type { ShoppingListItem } from '@/domain/entities/shopping';
import { UNIT_LABELS } from '@/domain/entities/unit';
import { groupShoppingItemsByCategory } from '@/domain/services/shopping-list-service';
import { useAuth } from '@/features/auth/auth-context';
import { useUserPantryQuery } from '@/features/pantry/use-pantry';
import { useUserRecipesQuery } from '@/features/recipes/use-recipes';
import { GenerateFromPlanModal } from '@/features/shopping/components/GenerateFromPlanModal';
import { ShoppingItemFormModal } from '@/features/shopping/components/ShoppingItemFormModal';
import { TransferToPantryModal } from '@/features/shopping/components/TransferToPantryModal';
import {
  type TransferItemAction,
  useDeleteShoppingItemMutation,
  useSaveShoppingItemsMutation,
  useToggleShoppingItemMutation,
  useTransferPurchasedToPantryMutation,
  useUserShoppingListQuery,
} from '@/features/shopping/use-shopping';
import { useAppTheme } from '@/theme/use-app-theme';

type ShoppingFilter = 'to_buy' | 'purchased' | 'all';

function formatShoppingQty(item: ShoppingListItem): string {
  if (item.quantity === null || item.unit === null) return 'Quantité libre';
  const formatted = Number.isInteger(item.quantity)
    ? String(item.quantity)
    : String(item.quantity).replace('.', ',');
  return `${formatted} ${UNIT_LABELS[item.unit]}`;
}

export default function ShoppingScreen() {
  const { user } = useAuth();
  const { theme } = useAppTheme();

  const [activeFilter, setActiveFilter] = useState<ShoppingFilter>('to_buy');
  const [isGenerateOpen, setIsGenerateOpen] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ShoppingListItem | null>(null);
  const [isTransferOpen, setIsTransferOpen] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const shoppingQuery = useUserShoppingListQuery();
  const recipesQuery = useUserRecipesQuery();
  const pantryQuery = useUserPantryQuery();

  const saveMutation = useSaveShoppingItemsMutation();
  const toggleMutation = useToggleShoppingItemMutation();
  const deleteMutation = useDeleteShoppingItemMutation();
  const transferMutation = useTransferPurchasedToPantryMutation();

  const allItems = useMemo(() => shoppingQuery.data ?? [], [shoppingQuery.data]);
  const recipes = useMemo(() => recipesQuery.data ?? [], [recipesQuery.data]);
  const pantryItems = useMemo(() => pantryQuery.data ?? [], [pantryQuery.data]);

  const toBuyItems = useMemo(() => allItems.filter((i) => !i.isPurchased), [allItems]);
  const purchasedItems = useMemo(() => allItems.filter((i) => i.isPurchased), [allItems]);

  const visibleItems = useMemo(() => {
    if (activeFilter === 'to_buy') return toBuyItems;
    if (activeFilter === 'purchased') return purchasedItems;
    return allItems;
  }, [activeFilter, allItems, purchasedItems, toBuyItems]);

  const sections = useMemo(() => groupShoppingItemsByCategory(visibleItems), [visibleItems]);

  const handleConfirmDelete = (item: ShoppingListItem) => {
    Alert.alert(
      'Supprimer cet article ?',
      `Retirer « ${item.displayName} » de votre liste de courses ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: () => {
            void deleteMutation.mutateAsync(item.id);
          },
        },
      ],
    );
  };

  const handleSaveSingle = async (item: ShoppingListItem) => {
    setStatusFeedback(null);
    await saveMutation.mutateAsync([item]);
  };

  const handleSaveMerged = async (items: ShoppingListItem[]) => {
    setStatusFeedback(null);
    await saveMutation.mutateAsync(items);
    setActiveFilter('to_buy');
    setStatusFeedback(`${items.length} article(s) ajouté(s) ou mis à jour dans votre liste.`);
  };

  const handleTransferConfirm = async (
    transfers: TransferItemAction[],
    removeFromListAfterTransfer: boolean,
  ) => {
    setStatusFeedback(null);
    const count = await transferMutation.mutateAsync({
      transfers,
      removeFromListAfterTransfer,
    });
    setStatusFeedback(`${count} article(s) transféré(s) dans Mon stock.`);
  };

  return (
    <ScreenContainer>
      {/* En-tête et actions */}
      <View className="mb-4">
        <Text className="text-xl font-bold text-ink dark:text-white">Liste de courses</Text>
        <Text className="mt-0.5 text-xs text-ink-muted dark:text-gray-400">
          Calculée à partir de vos repas planifiés en déduisant votre stock actuel
        </Text>

        <View className="mt-4 flex-row gap-3">
          <View className="flex-1">
            <Button
              label="Depuis le planning"
              icon="sparkles-outline"
              variant="secondary"
              fullWidth
              onPress={() => setIsGenerateOpen(true)}
            />
          </View>
          <View className="flex-1">
            <Button
              label="Ajouter un article"
              icon="add-outline"
              variant="primary"
              fullWidth
              onPress={() => {
                setEditingItem(null);
                setIsFormOpen(true);
              }}
            />
          </View>
        </View>
      </View>

      {statusFeedback ? (
        <View className="mb-4">
          <BannerNotice
            icon="checkmark-circle-outline"
            title="Liste mise à jour"
            message={statusFeedback}
          />
        </View>
      ) : null}

      {/* Résumé compteurs */}
      <Card className="mb-4 flex-row items-center justify-around py-3">
        <View className="items-center">
          <Text className="text-lg font-bold text-ink dark:text-white">{toBuyItems.length}</Text>
          <Text className="text-xs text-ink-muted dark:text-gray-400">À acheter</Text>
        </View>
        <View className="h-8 w-[1px] bg-gray-200 dark:bg-gray-700" />
        <View className="items-center">
          <Text className="text-lg font-bold text-brand dark:text-green-400">
            {purchasedItems.length}
          </Text>
          <Text className="text-xs text-ink-muted dark:text-gray-400">Achetés</Text>
        </View>
      </Card>

      {/* Transfert confirmé des achats vers Mon stock */}
      {purchasedItems.length > 0 ? (
        <View className="mb-4">
          <Button
            label={`Ajouter les achats à Mon stock (${purchasedItems.length})`}
            icon="cube-outline"
            variant="accent"
            fullWidth
            onPress={() => setIsTransferOpen(true)}
          />
        </View>
      ) : null}

      {/* Filtres */}
      <View className="mb-4 flex-row gap-2">
        <FilterChip
          label={`À acheter (${toBuyItems.length})`}
          selected={activeFilter === 'to_buy'}
          onPress={() => setActiveFilter('to_buy')}
        />
        <FilterChip
          label={`Achetés (${purchasedItems.length})`}
          selected={activeFilter === 'purchased'}
          onPress={() => setActiveFilter('purchased')}
        />
        <FilterChip
          label={`Tous (${allItems.length})`}
          selected={activeFilter === 'all'}
          onPress={() => setActiveFilter('all')}
        />
      </View>

      {shoppingQuery.isLoading ? (
        <LoadingState message="Chargement de votre liste de courses..." />
      ) : shoppingQuery.isError ? (
        <ErrorState
          message={
            shoppingQuery.error instanceof Error
              ? shoppingQuery.error.message
              : 'Impossible de charger votre liste de courses.'
          }
          onRetry={() => void shoppingQuery.refetch()}
        />
      ) : sections.length === 0 ? (
        <EmptyState
          icon="cart-outline"
          title={
            activeFilter === 'purchased'
              ? 'Aucun article coché comme acheté'
              : activeFilter === 'to_buy' && purchasedItems.length > 0
                ? 'Toutes vos courses sont cochées'
                : 'Votre liste de courses est vide'
          }
          description={
            activeFilter === 'purchased'
              ? 'Cochez les produits achetés en rayon pour pouvoir les transférer dans Mon stock.'
              : 'Générez vos articles manquants depuis le planning ou ajoutez un produit manuellement.'
          }
          actionLabel="Ajouter un article"
          actionIcon="add-circle-outline"
          onActionPress={() => {
            setEditingItem(null);
            setIsFormOpen(true);
          }}
        />
      ) : (
        <View className="gap-5">
          {sections.map((section) => (
            <View key={section.category}>
              <View className="mb-2 flex-row items-center justify-between">
                <Text className="text-xs font-bold uppercase tracking-wider text-ink-muted dark:text-gray-400">
                  {INGREDIENT_CATEGORY_LABELS[section.category]}
                </Text>
                <Text className="text-xs text-ink-muted dark:text-gray-500">
                  {section.items.length}
                </Text>
              </View>

              <View className="gap-2">
                {section.items.map((item) => (
                  <Card key={item.id} className={item.isPurchased ? 'opacity-70' : ''}>
                    <View className="flex-row items-center gap-3">
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: item.isPurchased }}
                        accessibilityLabel={
                          item.isPurchased
                            ? `Marquer ${item.displayName} comme non acheté`
                            : `Marquer ${item.displayName} comme acheté`
                        }
                        hitSlop={10}
                        onPress={() =>
                          void toggleMutation.mutateAsync({
                            itemId: item.id,
                            isPurchased: !item.isPurchased,
                          })
                        }
                      >
                        <Ionicons
                          name={item.isPurchased ? 'checkbox' : 'square-outline'}
                          size={24}
                          color={item.isPurchased ? theme.primary : theme.textSecondary}
                        />
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Modifier ${item.displayName}`}
                        onPress={() => {
                          setEditingItem(item);
                          setIsFormOpen(true);
                        }}
                        className="flex-1"
                      >
                        <Text
                          className={`text-sm font-bold ${
                            item.isPurchased
                              ? 'text-ink-muted line-through dark:text-gray-400'
                              : 'text-ink dark:text-white'
                          }`}
                        >
                          {item.displayName}
                        </Text>
                        <View className="mt-1 flex-row flex-wrap items-center gap-2">
                          <Text className="text-xs text-ink-muted dark:text-gray-400">
                            {formatShoppingQty(item)}
                          </Text>
                          {!item.ingredientId ? <Badge label="Libre" tone="neutral" /> : null}
                        </View>
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Supprimer ${item.displayName}`}
                        hitSlop={8}
                        onPress={() => handleConfirmDelete(item)}
                        className="h-9 w-9 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-700"
                      >
                        <Ionicons name="trash-outline" size={16} color={theme.textSecondary} />
                      </Pressable>
                    </View>
                  </Card>
                ))}
              </View>
            </View>
          ))}
        </View>
      )}

      {user ? (
        <>
          <ShoppingItemFormModal
            visible={isFormOpen}
            userId={user.id}
            editingItem={editingItem}
            isSubmitting={saveMutation.isPending || deleteMutation.isPending}
            onClose={() => setIsFormOpen(false)}
            onSave={handleSaveSingle}
            onDelete={async (itemId) => {
              await deleteMutation.mutateAsync(itemId);
            }}
          />

          <GenerateFromPlanModal
            visible={isGenerateOpen}
            userId={user.id}
            recipes={recipes}
            pantryItems={pantryItems}
            existingShoppingItems={allItems}
            isSubmitting={saveMutation.isPending}
            onClose={() => setIsGenerateOpen(false)}
            onSaveMerged={handleSaveMerged}
          />
        </>
      ) : null}

      <TransferToPantryModal
        visible={isTransferOpen}
        purchasedItems={purchasedItems}
        pantryItems={pantryItems}
        isSubmitting={transferMutation.isPending}
        onClose={() => setIsTransferOpen(false)}
        onConfirmTransfer={handleTransferConfirm}
      />
    </ScreenContainer>
  );
}

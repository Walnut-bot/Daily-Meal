import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  Badge,
  BannerNotice,
  Button,
  Card,
  EmptyState,
  ErrorState,
  FilterChip,
  LoadingState,
} from '@/components/ui';
import { INGREDIENT_CATEGORY_LABELS } from '@/domain/entities/ingredient';
import type { PantryItem } from '@/domain/entities/pantry-item';
import type { Recipe } from '@/domain/entities/recipe';
import type { ShoppingListItem } from '@/domain/entities/shopping';
import { UNIT_LABELS } from '@/domain/entities/unit';
import {
  type GeneratedShoppingItemDraft,
  generateShoppingListFromPlan,
  mergeDraftsIntoShoppingList,
} from '@/domain/services/shopping-list-service';
import { formatWeekRangeLabel, getWeekDays } from '@/domain/services/week-dates';
import { useWeekMealEntriesQuery } from '@/features/planning/use-planning';
import { generateClientUuid } from '@/lib/utils/uuid';
import { useAppTheme } from '@/theme/use-app-theme';

export interface GenerateFromPlanModalProps {
  visible: boolean;
  userId: string;
  recipes: readonly Recipe[];
  pantryItems: readonly PantryItem[];
  existingShoppingItems: readonly ShoppingListItem[];
  isSubmitting: boolean;
  onClose: () => void;
  onSaveMerged: (items: ShoppingListItem[]) => Promise<void>;
}

function formatDraftQty(draft: GeneratedShoppingItemDraft): string {
  if (draft.quantity === null || draft.unit === null) return 'Quantité libre';
  const formatted = Number.isInteger(draft.quantity)
    ? String(draft.quantity)
    : String(draft.quantity).replace('.', ',');
  return `${formatted} ${UNIT_LABELS[draft.unit]}`;
}

function GenerateFromPlanBody({
  userId,
  recipes,
  pantryItems,
  existingShoppingItems,
  isSubmitting,
  onClose,
  onSaveMerged,
}: Omit<GenerateFromPlanModalProps, 'visible'>) {
  const { theme } = useAppTheme();
  const [weekOffset, setWeekOffset] = useState(0);
  const [includeOptional, setIncludeOptional] = useState(false);
  const [includeUncertainStock, setIncludeUncertainStock] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const weekDays = useMemo(() => getWeekDays(new Date(), weekOffset), [weekOffset]);
  const startDate = weekDays[0]?.isoDate ?? '';
  const endDate = weekDays[6]?.isoDate ?? '';
  const rangeLabel = useMemo(() => formatWeekRangeLabel(weekDays), [weekDays]);

  const entriesQuery = useWeekMealEntriesQuery(startDate, endDate);

  const generation = useMemo(
    () =>
      generateShoppingListFromPlan({
        entries: entriesQuery.data ?? [],
        recipes,
        pantryItems,
        includeOptional,
      }),
    [entriesQuery.data, includeOptional, pantryItems, recipes],
  );

  const selectedDrafts = useMemo(
    () =>
      includeUncertainStock
        ? [...generation.itemsToBuy, ...generation.itemsToVerify]
        : generation.itemsToBuy,
    [generation.itemsToBuy, generation.itemsToVerify, includeUncertainStock],
  );

  const handleConfirm = async () => {
    if (selectedDrafts.length === 0) return;
    setSubmitError(null);
    try {
      const merged = mergeDraftsIntoShoppingList({
        existingItems: existingShoppingItems,
        drafts: selectedDrafts,
        userId,
        idFactory: generateClientUuid,
        nowIso: new Date().toISOString(),
      });
      await onSaveMerged(merged);
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Impossible d'ajouter les articles à la liste.",
      );
    }
  };

  return (
    <View className="flex-1">
      <ScrollView className="flex-1 px-4 pt-4" contentContainerClassName="pb-8">
        {submitError ? (
          <View className="mb-4">
            <ErrorState message={submitError} />
          </View>
        ) : null}

        <Card className="mb-4 gap-3">
          <Text className="text-xs font-semibold uppercase text-ink-muted dark:text-gray-400">
            Période à analyser
          </Text>
          <View className="flex-row flex-wrap gap-2">
            <FilterChip
              label="Cette semaine"
              selected={weekOffset === 0}
              onPress={() => setWeekOffset(0)}
            />
            <FilterChip
              label="Semaine prochaine"
              selected={weekOffset === 1}
              onPress={() => setWeekOffset(1)}
            />
          </View>
          <Text className="text-xs text-ink-muted dark:text-gray-400">{rangeLabel}</Text>

          <View className="flex-row items-center justify-between border-t border-gray-100 pt-3 dark:border-gray-700">
            <Text className="flex-1 pr-3 text-sm text-ink dark:text-white">
              Inclure les ingrédients facultatifs
            </Text>
            <Switch
              value={includeOptional}
              onValueChange={setIncludeOptional}
              trackColor={{ true: theme.primary }}
            />
          </View>

          {generation.itemsToVerify.length > 0 ? (
            <View className="flex-row items-center justify-between border-t border-gray-100 pt-3 dark:border-gray-700">
              <View className="flex-1 pr-3">
                <Text className="text-sm text-ink dark:text-white">
                  Ajouter aussi les {generation.itemsToVerify.length} à vérifier
                </Text>
                <Text className="text-xs text-ink-muted dark:text-gray-400">
                  Stock à quantité inconnue ou unité non comparable
                </Text>
              </View>
              <Switch
                value={includeUncertainStock}
                onValueChange={setIncludeUncertainStock}
                trackColor={{ true: theme.accent }}
              />
            </View>
          ) : null}
        </Card>

        {entriesQuery.isLoading ? (
          <LoadingState message="Calcul des besoins depuis votre planning..." />
        ) : entriesQuery.isError ? (
          <ErrorState
            message="Impossible de lire votre planning."
            onRetry={() => void entriesQuery.refetch()}
          />
        ) : generation.plannedMealCount === 0 ? (
          <EmptyState
            icon="calendar-outline"
            title="Aucun repas planifié sur cette période"
            description="Ajoutez d'abord des recettes dans l'onglet Planning pour calculer vos ingrédients manquants."
          />
        ) : (
          <View className="gap-4">
            <View className="flex-row flex-wrap gap-2">
              <Badge label={`${generation.plannedMealCount} repas analysé(s)`} tone="neutral" />
              <Badge label={`${generation.coveredCount} couvert(s) par le stock`} tone="ready" />
              <Badge label={`${generation.itemsToBuy.length} manquant(s)`} tone="missing" />
              {generation.itemsToVerify.length > 0 ? (
                <Badge label={`${generation.itemsToVerify.length} à vérifier`} tone="almost" />
              ) : null}
            </View>

            {generation.warnings.map((w) => (
              <BannerNotice
                key={w}
                tone="warning"
                icon="alert-circle-outline"
                title="Attention"
                message={w}
              />
            ))}

            {generation.itemsToBuy.length === 0 && generation.itemsToVerify.length === 0 ? (
              <BannerNotice
                tone="info"
                icon="checkmark-circle-outline"
                title="Tout est déjà dans votre stock"
                message="Aucun ingrédient manquant détecté pour les repas planifiés de cette semaine."
              />
            ) : null}

            {generation.itemsToBuy.length > 0 ? (
              <View className="gap-2">
                <Text className="text-sm font-bold text-ink dark:text-white">
                  À acheter ({generation.itemsToBuy.length})
                </Text>
                {generation.itemsToBuy.map((draft, idx) => (
                  <Card key={`${draft.ingredientId}-${draft.unit ?? 'none'}-${idx}`}>
                    <View className="flex-row items-center justify-between gap-2">
                      <View className="flex-1">
                        <Text className="text-sm font-bold text-ink dark:text-white">
                          {draft.displayName}
                        </Text>
                        <Text className="text-xs text-ink-muted dark:text-gray-400">
                          {INGREDIENT_CATEGORY_LABELS[draft.category]} ·{' '}
                          {draft.sourceRecipeTitles.join(', ')}
                        </Text>
                      </View>
                      <Badge label={formatDraftQty(draft)} tone="missing" />
                    </View>
                    {draft.note ? (
                      <Text className="mt-1.5 text-xs text-accent-dark dark:text-orange-300">
                        {draft.note}
                      </Text>
                    ) : null}
                  </Card>
                ))}
              </View>
            ) : null}

            {generation.itemsToVerify.length > 0 ? (
              <View className="gap-2">
                <Text className="text-sm font-bold text-ink dark:text-white">
                  Présents mais à vérifier ({generation.itemsToVerify.length})
                </Text>
                {generation.itemsToVerify.map((draft, idx) => (
                  <Card key={`verify-${draft.ingredientId}-${draft.unit ?? 'none'}-${idx}`}>
                    <View className="flex-row items-center justify-between gap-2">
                      <View className="flex-1">
                        <Text className="text-sm font-bold text-ink dark:text-white">
                          {draft.displayName}
                        </Text>
                        <Text className="text-xs text-ink-muted dark:text-gray-400">
                          {draft.sourceRecipeTitles.join(', ')}
                        </Text>
                      </View>
                      <Badge label={formatDraftQty(draft)} tone="almost" />
                    </View>
                    {draft.note ? (
                      <Text className="mt-1.5 text-xs text-ink-muted dark:text-gray-300">
                        {draft.note}
                      </Text>
                    ) : null}
                  </Card>
                ))}
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>

      <View className="border-t border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-800">
        <Button
          label={
            selectedDrafts.length > 0
              ? `Ajouter ${selectedDrafts.length} article(s) à ma liste`
              : 'Rien à ajouter'
          }
          icon="cart-outline"
          size="lg"
          fullWidth
          disabled={selectedDrafts.length === 0}
          isLoading={isSubmitting}
          onPress={handleConfirm}
        />
      </View>
    </View>
  );
}

export function GenerateFromPlanModal({
  visible,
  userId,
  recipes,
  pantryItems,
  existingShoppingItems,
  isSubmitting,
  onClose,
  onSaveMerged,
}: GenerateFromPlanModalProps) {
  const { theme } = useAppTheme();

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView className="flex-1 bg-gray-50 dark:bg-gray-900">
        <View className="flex-row items-center justify-between border-b border-gray-200 bg-white px-4 py-3.5 dark:border-gray-700 dark:bg-gray-800">
          <View className="flex-1 pr-3">
            <Text className="text-lg font-bold text-ink dark:text-white">
              Générer depuis le planning
            </Text>
            <Text className="text-xs text-ink-muted dark:text-gray-400">
              Déduit votre stock avec conversion des unités compatibles
            </Text>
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

        {visible ? (
          <GenerateFromPlanBody
            userId={userId}
            recipes={recipes}
            pantryItems={pantryItems}
            existingShoppingItems={existingShoppingItems}
            isSubmitting={isSubmitting}
            onClose={onClose}
            onSaveMerged={onSaveMerged}
          />
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

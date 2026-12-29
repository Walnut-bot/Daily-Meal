import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import {
  Badge,
  BannerNotice,
  Button,
  Card,
  ErrorState,
  LoadingState,
  ScreenContainer,
} from '@/components/ui';
import type { MealPlan, MealPlanEntry, MealType } from '@/domain/entities/planning';
import type { Recipe } from '@/domain/entities/recipe';
import type { RecommendationCategory } from '@/domain/entities/recommendation';
import {
  findPlanForWeek,
  getReusablePlans,
  groupEntriesByDayAndType,
} from '@/domain/services/planning-service';
import { evaluateRecipeAgainstPantry } from '@/domain/services/recommendation-engine';
import { generateShoppingListFromPlan } from '@/domain/services/shopping-list-service';
import {
  formatLocalIsoDate,
  formatWeekRangeLabel,
  getWeekDays,
} from '@/domain/services/week-dates';
import { useUserPantryQuery } from '@/features/pantry/use-pantry';
import { AutoPlanModal } from '@/features/planning/components/AutoPlanModal';
import {
  MealSlotPickerModal,
  type MealSlotPickerTarget,
} from '@/features/planning/components/MealSlotPickerModal';
import { ReusePlanModal } from '@/features/planning/components/ReusePlanModal';
import {
  useApplyMealPlanBatchMutation,
  useDeleteMealPlanEntryMutation,
  useReusePreviousPlanMutation,
  useSaveMealPlanEntryMutation,
  useUserMealPlansQuery,
  useWeekMealEntriesQuery,
} from '@/features/planning/use-planning';
import { useUserRecipesQuery } from '@/features/recipes/use-recipes';
import { useAppTheme } from '@/theme/use-app-theme';

const FEASIBILITY_BADGE: Record<
  RecommendationCategory,
  { label: string; tone: 'ready' | 'almost' | 'missing' }
> = {
  ready: { label: 'Prêt', tone: 'ready' },
  almost_ready: { label: 'Presque prêt', tone: 'almost' },
  needs_shopping: { label: 'À compléter', tone: 'missing' },
};

export default function PlanningScreen() {
  const router = useRouter();
  const { theme } = useAppTheme();
  const [weekOffset, setWeekOffset] = useState(0);
  const [pickerTarget, setPickerTarget] = useState<MealSlotPickerTarget | null>(null);
  const [isAutoPlanOpen, setIsAutoPlanOpen] = useState(false);
  const [isReuseOpen, setIsReuseOpen] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const weekDays = useMemo(() => getWeekDays(new Date(), weekOffset), [weekOffset]);
  const weekRangeLabel = useMemo(() => formatWeekRangeLabel(weekDays), [weekDays]);
  const startDate = weekDays[0]?.isoDate ?? '';
  const endDate = weekDays[6]?.isoDate ?? '';
  const todayIso = useMemo(() => formatLocalIsoDate(new Date()), []);

  const plansQuery = useUserMealPlansQuery();
  const entriesQuery = useWeekMealEntriesQuery(startDate, endDate);
  const recipesQuery = useUserRecipesQuery();
  const pantryQuery = useUserPantryQuery();

  const saveEntryMutation = useSaveMealPlanEntryMutation();
  const applyBatchMutation = useApplyMealPlanBatchMutation();
  const reusePlanMutation = useReusePreviousPlanMutation();
  const deleteEntryMutation = useDeleteMealPlanEntryMutation();

  const allPlans = useMemo(() => plansQuery.data ?? [], [plansQuery.data]);
  const weekEntries = useMemo(() => entriesQuery.data ?? [], [entriesQuery.data]);
  const allRecipes = useMemo(() => recipesQuery.data ?? [], [recipesQuery.data]);
  const pantryItems = useMemo(() => pantryQuery.data ?? [], [pantryQuery.data]);

  const currentPlan = useMemo(
    () => findPlanForWeek(allPlans, startDate, endDate),
    [allPlans, endDate, startDate],
  );
  const reusablePlans = useMemo(() => getReusablePlans(allPlans, startDate), [allPlans, startDate]);

  const recipeById = useMemo(() => {
    const map = new Map<string, Recipe>();
    for (const r of allRecipes) {
      map.set(r.id, r);
    }
    return map;
  }, [allRecipes]);

  const validPublishedRecipeIds = useMemo(
    () => new Set(allRecipes.filter((r) => !r.isDraft && r.deletedAt === null).map((r) => r.id)),
    [allRecipes],
  );

  const dayGroups = useMemo(
    () => groupEntriesByDayAndType(weekEntries, weekDays),
    [weekDays, weekEntries],
  );

  const dayGroupByDate = useMemo(() => {
    const map = new Map(dayGroups.map((g) => [g.isoDate, g]));
    return map;
  }, [dayGroups]);

  const weeklyShoppingCheck = useMemo(() => {
    if (weekEntries.length === 0) return null;
    return generateShoppingListFromPlan({
      entries: weekEntries,
      recipes: allRecipes,
      pantryItems,
    });
  }, [allRecipes, pantryItems, weekEntries]);

  const handleSaveEntry = async (payload: {
    existingEntryId?: string | undefined;
    mealDate: string;
    mealType: MealType;
    recipeId: string;
    servings: number;
  }) => {
    setStatusFeedback(null);
    await saveEntryMutation.mutateAsync({
      ...payload,
      weekPlans: allPlans,
      startDate,
      endDate,
      weekRangeLabel,
    });
  };

  const handleApplyAutoPlan = async (payload: {
    entriesToDeleteIds: string[];
    newMeals: { mealDate: string; mealType: MealType; recipeId: string; servings: number }[];
  }) => {
    setStatusFeedback(null);
    await applyBatchMutation.mutateAsync({
      weekPlans: allPlans,
      startDate,
      endDate,
      weekRangeLabel,
      entriesToDeleteIds: payload.entriesToDeleteIds,
      newMeals: payload.newMeals,
    });
    setStatusFeedback(
      `${payload.newMeals.length} repas ajouté(s) par la planification automatique.`,
    );
  };

  const handleReusePlan = async (sourcePlan: MealPlan, replaceExisting: boolean) => {
    setStatusFeedback(null);
    const result = await reusePlanMutation.mutateAsync({
      sourcePlan,
      targetWeekPlans: allPlans,
      targetStartDate: startDate,
      targetEndDate: endDate,
      targetWeekRangeLabel: weekRangeLabel,
      existingTargetEntryIds: weekEntries.map((e) => e.id),
      replaceExisting,
      validPublishedRecipeIds,
    });

    if (result.copiedCount === 0) {
      setStatusFeedback(
        'Aucun repas exploitable trouvé dans ce planning (recettes supprimées ou encore en brouillon).',
      );
    } else if (result.skippedCount > 0) {
      setStatusFeedback(
        `${result.copiedCount} repas copié(s) (${result.skippedCount} ignoré(s) car recette supprimée ou brouillon).`,
      );
    } else {
      setStatusFeedback(`${result.copiedCount} repas copié(s) depuis « ${sourcePlan.name} ».`);
    }
  };

  const renderSlotRow = (
    mealType: MealType,
    entries: readonly MealPlanEntry[],
    dayLabel: string,
    mealDate: string,
  ) => {
    const label = mealType === 'lunch' ? 'Déjeuner' : 'Dîner';
    const firstEntry = entries[0] ?? null;

    return (
      <View className="gap-2 rounded-xl bg-gray-50 px-3 py-2.5 dark:bg-gray-900/70">
        <View className="flex-row items-center justify-between">
          <Text className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-gray-400">
            {label}
          </Text>
          <Button
            label={firstEntry ? 'Ajouter' : 'Choisir'}
            icon="add-outline"
            size="sm"
            variant="ghost"
            onPress={() =>
              setPickerTarget({
                mealDate,
                dayLabel,
                mealType,
                existingEntry: null,
              })
            }
          />
        </View>

        {entries.length === 0 ? (
          <Text className="pb-1 text-xs text-ink-muted dark:text-gray-500">Non planifié</Text>
        ) : (
          <View className="gap-2">
            {entries.map((entry) => {
              const recipe = recipeById.get(entry.recipeId);
              const evalResult = recipe
                ? evaluateRecipeAgainstPantry(recipe, pantryItems, {
                    targetServings: entry.servings,
                    referenceIsoDate: todayIso,
                  })
                : null;
              const badge = evalResult ? FEASIBILITY_BADGE[evalResult.category] : null;

              return (
                <Pressable
                  key={entry.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Modifier ${recipe?.title ?? 'repas'} pour ${dayLabel} ${label}`}
                  onPress={() =>
                    setPickerTarget({
                      mealDate,
                      dayLabel,
                      mealType,
                      existingEntry: entry,
                    })
                  }
                  className="flex-row items-center justify-between rounded-lg bg-white px-3 py-2 dark:bg-gray-800"
                >
                  <View className="flex-1 pr-2">
                    <Text className="text-sm font-bold text-ink dark:text-white" numberOfLines={1}>
                      {recipe ? recipe.title : 'Recette introuvable'}
                    </Text>
                    <Text className="mt-0.5 text-xs text-ink-muted dark:text-gray-400">
                      {entry.servings} portion{entry.servings > 1 ? 's' : ''}
                    </Text>
                  </View>
                  <View className="flex-row items-center gap-2">
                    {badge ? (
                      <Badge label={badge.label} tone={badge.tone} />
                    ) : (
                      <Badge label="Indisponible" tone="neutral" />
                    )}
                    <Ionicons name="create-outline" size={16} color={theme.textSecondary} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    );
  };

  const isLoading = plansQuery.isLoading || entriesQuery.isLoading || recipesQuery.isLoading;
  const loadError = plansQuery.error ?? entriesQuery.error ?? recipesQuery.error;

  return (
    <ScreenContainer>
      {/* Sélecteur de semaine */}
      <Card className="mb-4">
        <View className="flex-row items-center justify-between">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Semaine précédente"
            hitSlop={8}
            onPress={() => {
              setStatusFeedback(null);
              setWeekOffset((prev) => prev - 1);
            }}
            className="h-10 w-10 items-center justify-center rounded-xl bg-gray-100 dark:bg-gray-700"
          >
            <Ionicons name="chevron-back" size={20} color={theme.textPrimary} />
          </Pressable>

          <View className="items-center px-2">
            <Text className="text-base font-bold text-ink dark:text-white">{weekRangeLabel}</Text>
            <Text className="mt-0.5 text-xs text-ink-muted dark:text-gray-400">
              {weekOffset === 0
                ? 'Semaine en cours'
                : weekOffset > 0
                  ? `Dans ${weekOffset} semaine(s)`
                  : `Il y a ${Math.abs(weekOffset)} semaine(s)`}
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Semaine suivante"
            hitSlop={8}
            onPress={() => {
              setStatusFeedback(null);
              setWeekOffset((prev) => prev + 1);
            }}
            className="h-10 w-10 items-center justify-center rounded-xl bg-gray-100 dark:bg-gray-700"
          >
            <Ionicons name="chevron-forward" size={20} color={theme.textPrimary} />
          </Pressable>
        </View>

        {weekOffset !== 0 ? (
          <View className="mt-3 self-center">
            <Button
              label="Revenir à aujourd'hui"
              size="sm"
              variant="ghost"
              onPress={() => {
                setStatusFeedback(null);
                setWeekOffset(0);
              }}
            />
          </View>
        ) : null}

        {currentPlan ? (
          <Text className="mt-2 text-center text-xs text-brand dark:text-green-400">
            {currentPlan.name} · {weekEntries.length} repas planifié
            {weekEntries.length > 1 ? 's' : ''}
          </Text>
        ) : null}
      </Card>

      {/* Actions intelligentes */}
      <View className="mb-4 flex-row flex-wrap gap-2">
        <View className="flex-1">
          <Button
            label="Auto-planifier"
            icon="sparkles-outline"
            variant="primary"
            fullWidth
            onPress={() => setIsAutoPlanOpen(true)}
          />
        </View>
        <View className="flex-1">
          <Button
            label="Réutiliser"
            icon="copy-outline"
            variant="secondary"
            fullWidth
            onPress={() => setIsReuseOpen(true)}
          />
        </View>
      </View>

      {statusFeedback ? (
        <View className="mb-4">
          <BannerNotice
            icon="checkmark-circle-outline"
            title="Planning mis à jour"
            message={statusFeedback}
          />
        </View>
      ) : null}

      {/* Vérification honnête du stock pour la semaine */}
      {weeklyShoppingCheck && weeklyShoppingCheck.plannedMealCount > 0 ? (
        <View className="mb-4">
          {weeklyShoppingCheck.itemsToBuy.length === 0 &&
          weeklyShoppingCheck.itemsToVerify.length === 0 ? (
            <BannerNotice
              tone="info"
              icon="checkmark-circle-outline"
              title="Stock suffisant pour la semaine"
              message={`Tous les ingrédients nécessaires aux ${weeklyShoppingCheck.plannedMealCount} repas planifiés sont disponibles en quantité vérifiée.`}
            />
          ) : (
            <Card className="border-accent bg-orange-50/70 dark:border-orange-500 dark:bg-orange-950/30">
              <Text className="text-sm font-bold text-ink dark:text-white">
                Ingrédients à compléter pour cette semaine
              </Text>
              <Text className="mt-1 text-xs text-ink-muted dark:text-gray-300">
                {weeklyShoppingCheck.itemsToBuy.length} manquant(s)
                {weeklyShoppingCheck.itemsToVerify.length > 0
                  ? ` et ${weeklyShoppingCheck.itemsToVerify.length} à vérifier (quantité inconnue ou unité différente)`
                  : ''}{' '}
                pour {weeklyShoppingCheck.plannedMealCount} repas planifié(s).
              </Text>
              <View className="mt-3 self-start">
                <Button
                  label="Voir ma liste de courses"
                  icon="cart-outline"
                  size="sm"
                  variant="accent"
                  onPress={() => router.push('/(tabs)/shopping')}
                />
              </View>
            </Card>
          )}
        </View>
      ) : null}

      {isLoading ? (
        <LoadingState message="Chargement de votre planning..." />
      ) : loadError ? (
        <ErrorState
          message={
            loadError instanceof Error ? loadError.message : 'Impossible de charger le planning.'
          }
          onRetry={() => {
            void plansQuery.refetch();
            void entriesQuery.refetch();
            void recipesQuery.refetch();
          }}
        />
      ) : (
        <View className="gap-3">
          {weekDays.map((day) => {
            const group = dayGroupByDate.get(day.isoDate);
            const dayLabel = `${day.dayShortLabel} ${day.dayNumberLabel} ${day.monthShortLabel}`;

            return (
              <Card
                key={day.isoDate}
                className={day.isToday ? 'border-brand dark:border-green-500' : ''}
              >
                <View className="mb-3 flex-row items-center justify-between">
                  <View className="flex-row items-center gap-2">
                    <Text className="text-base font-bold text-ink dark:text-white">{dayLabel}</Text>
                    {day.isToday ? <Badge label="Aujourd'hui" tone="ready" /> : null}
                  </View>
                </View>

                <View className="gap-2.5">
                  {renderSlotRow('lunch', group?.lunch ?? [], dayLabel, day.isoDate)}
                  {renderSlotRow('dinner', group?.dinner ?? [], dayLabel, day.isoDate)}
                </View>
              </Card>
            );
          })}
        </View>
      )}

      {/* Modales */}
      <MealSlotPickerModal
        visible={pickerTarget !== null}
        target={pickerTarget}
        recipes={allRecipes}
        pantryItems={pantryItems}
        isSubmitting={saveEntryMutation.isPending || deleteEntryMutation.isPending}
        onClose={() => setPickerTarget(null)}
        onCreateRecipe={() => router.push('/recipes/new')}
        onSave={handleSaveEntry}
        onDelete={async (entryId) => {
          await deleteEntryMutation.mutateAsync(entryId);
          setStatusFeedback('Repas retiré du planning.');
        }}
      />

      <AutoPlanModal
        visible={isAutoPlanOpen}
        weekDays={weekDays}
        recipes={allRecipes}
        pantryItems={pantryItems}
        existingEntries={weekEntries}
        isSubmitting={applyBatchMutation.isPending}
        onClose={() => setIsAutoPlanOpen(false)}
        onApply={handleApplyAutoPlan}
      />

      <ReusePlanModal
        visible={isReuseOpen}
        reusablePlans={reusablePlans}
        hasExistingEntriesInTargetWeek={weekEntries.length > 0}
        isSubmitting={reusePlanMutation.isPending}
        onClose={() => setIsReuseOpen(false)}
        onReuse={handleReusePlan}
      />
    </ScreenContainer>
  );
}

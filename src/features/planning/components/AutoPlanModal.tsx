import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Badge, BannerNotice, Button, Card, ErrorState, FilterChip } from '@/components/ui';
import type { PantryItem } from '@/domain/entities/pantry-item';
import type { MealPlanEntry, MealType } from '@/domain/entities/planning';
import type { Difficulty, Recipe } from '@/domain/entities/recipe';
import { DIFFICULTY_LABELS } from '@/domain/entities/recipe';
import type { RecommendationCategory } from '@/domain/entities/recommendation';
import { generateAutoMealPlan, MEAL_TYPE_LABELS } from '@/domain/services/planning-service';
import { formatLocalIsoDate, type WeekDayInfo } from '@/domain/services/week-dates';
import { useAppTheme } from '@/theme/use-app-theme';

export interface AutoPlanModalProps {
  visible: boolean;
  weekDays: readonly WeekDayInfo[];
  recipes: readonly Recipe[];
  pantryItems: readonly PantryItem[];
  existingEntries: readonly MealPlanEntry[];
  isSubmitting: boolean;
  onClose: () => void;
  onApply: (payload: {
    entriesToDeleteIds: string[];
    newMeals: { mealDate: string; mealType: MealType; recipeId: string; servings: number }[];
  }) => Promise<void>;
}

const TIME_OPTIONS: readonly { label: string; value: number | null }[] = [
  { label: 'Illimité', value: null },
  { label: '≤ 20 min', value: 20 },
  { label: '≤ 30 min', value: 30 },
  { label: '≤ 45 min', value: 45 },
  { label: '≤ 60 min', value: 60 },
];

const FEASIBILITY_BADGE: Record<
  RecommendationCategory,
  { label: string; tone: 'ready' | 'almost' | 'missing' }
> = {
  ready: { label: 'Prêt', tone: 'ready' },
  almost_ready: { label: 'Presque prêt', tone: 'almost' },
  needs_shopping: { label: 'À compléter', tone: 'missing' },
};

function AutoPlanBody({
  weekDays,
  recipes,
  pantryItems,
  existingEntries,
  isSubmitting,
  onClose,
  onApply,
}: Omit<AutoPlanModalProps, 'visible'>) {
  const { theme } = useAppTheme();
  const [defaultServings, setDefaultServings] = useState(2);
  const [maxTotalTimeMinutes, setMaxTotalTimeMinutes] = useState<number | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null);
  const [prioritizeExpiring, setPrioritizeExpiring] = useState(true);
  const [onlyAvailableStock, setOnlyAvailableStock] = useState(false);
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const dayLabelByIso = useMemo(() => {
    const map = new Map<string, string>();
    for (const day of weekDays) {
      map.set(day.isoDate, `${day.dayShortLabel} ${day.dayNumberLabel}`);
    }
    return map;
  }, [weekDays]);

  const targetDates = useMemo(() => weekDays.map((d) => d.isoDate), [weekDays]);
  const todayIso = useMemo(() => formatLocalIsoDate(new Date()), []);

  const planPreview = useMemo(
    () =>
      generateAutoMealPlan({
        recipes,
        pantryItems,
        targetDates,
        existingEntries,
        preferences: {
          defaultServings,
          maxTotalTimeMinutes,
          difficulty,
          prioritizeExpiring,
          onlyAvailableStock,
          overwriteExisting,
        },
        referenceIsoDate: todayIso,
      }),
    [
      defaultServings,
      difficulty,
      existingEntries,
      maxTotalTimeMinutes,
      onlyAvailableStock,
      overwriteExisting,
      pantryItems,
      prioritizeExpiring,
      recipes,
      targetDates,
      todayIso,
    ],
  );

  const handleConfirm = async () => {
    if (planPreview.suggestions.length === 0) return;
    setSubmitError(null);
    try {
      await onApply({
        entriesToDeleteIds: overwriteExisting ? existingEntries.map((e) => e.id) : [],
        newMeals: planPreview.suggestions.map((s) => ({
          mealDate: s.mealDate,
          mealType: s.mealType,
          recipeId: s.recipeId,
          servings: s.servings,
        })),
      });
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Impossible d'enregistrer ce planning automatique.",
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

        {/* Critères */}
        <Card className="mb-4 gap-4">
          <View className="flex-row items-center justify-between">
            <View>
              <Text className="text-sm font-bold text-ink dark:text-white">Portions par repas</Text>
              <Text className="text-xs text-ink-muted dark:text-gray-400">
                Stock comparé à cette quantité
              </Text>
            </View>
            <View className="flex-row items-center gap-3">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Réduire les portions"
                onPress={() => setDefaultServings((p) => Math.max(1, p - 1))}
                className="h-9 w-9 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-700"
              >
                <Ionicons name="remove" size={18} color={theme.textPrimary} />
              </Pressable>
              <Text className="w-6 text-center text-base font-bold text-ink dark:text-white">
                {defaultServings}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Augmenter les portions"
                onPress={() => setDefaultServings((p) => Math.min(20, p + 1))}
                className="h-9 w-9 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-700"
              >
                <Ionicons name="add" size={18} color={theme.textPrimary} />
              </Pressable>
            </View>
          </View>

          <View>
            <Text className="mb-2 text-xs font-semibold uppercase text-ink-muted dark:text-gray-400">
              Temps maximum
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {TIME_OPTIONS.map((opt) => (
                <FilterChip
                  key={opt.label}
                  label={opt.label}
                  selected={maxTotalTimeMinutes === opt.value}
                  onPress={() => setMaxTotalTimeMinutes(opt.value)}
                />
              ))}
            </View>
          </View>

          <View>
            <Text className="mb-2 text-xs font-semibold uppercase text-ink-muted dark:text-gray-400">
              Difficulté
            </Text>
            <View className="flex-row flex-wrap gap-2">
              <FilterChip
                label="Toutes"
                selected={difficulty === null}
                onPress={() => setDifficulty(null)}
              />
              {(['easy', 'medium', 'hard'] as const).map((diff) => (
                <FilterChip
                  key={diff}
                  label={DIFFICULTY_LABELS[diff]}
                  selected={difficulty === diff}
                  onPress={() => setDifficulty(diff)}
                />
              ))}
            </View>
          </View>

          <View className="gap-3 border-t border-gray-100 pt-3 dark:border-gray-700">
            <View className="flex-row items-center justify-between">
              <View className="flex-1 pr-3">
                <Text className="text-sm font-medium text-ink dark:text-white">
                  Priorité anti-gaspillage
                </Text>
                <Text className="text-xs text-ink-muted dark:text-gray-400">
                  Utiliser d&apos;abord les produits proches de la péremption
                </Text>
              </View>
              <Switch
                value={prioritizeExpiring}
                onValueChange={setPrioritizeExpiring}
                trackColor={{ true: theme.primary }}
              />
            </View>

            <View className="flex-row items-center justify-between">
              <View className="flex-1 pr-3">
                <Text className="text-sm font-medium text-ink dark:text-white">
                  Stock 100 % disponible uniquement
                </Text>
                <Text className="text-xs text-ink-muted dark:text-gray-400">
                  Laisse vides les créneaux sans recette prête
                </Text>
              </View>
              <Switch
                value={onlyAvailableStock}
                onValueChange={setOnlyAvailableStock}
                trackColor={{ true: theme.primary }}
              />
            </View>

            {existingEntries.length > 0 ? (
              <View className="flex-row items-center justify-between">
                <View className="flex-1 pr-3">
                  <Text className="text-sm font-medium text-ink dark:text-white">
                    Remplacer les repas déjà prévus
                  </Text>
                  <Text className="text-xs text-ink-muted dark:text-gray-400">
                    Sinon, seuls les créneaux vides sont complétés
                  </Text>
                </View>
                <Switch
                  value={overwriteExisting}
                  onValueChange={setOverwriteExisting}
                  trackColor={{ true: theme.accent }}
                />
              </View>
            ) : null}
          </View>
        </Card>

        {/* Bilan d'honnêteté */}
        {planPreview.warningMessage ? (
          <View className="mb-4">
            <BannerNotice
              tone={planPreview.isFullyFeasible ? 'info' : 'warning'}
              icon="alert-circle-outline"
              title="Vérification de faisabilité"
              message={planPreview.warningMessage}
            />
          </View>
        ) : planPreview.isFullyFeasible && planPreview.suggestions.length > 0 ? (
          <View className="mb-4">
            <BannerNotice
              tone="info"
              icon="checkmark-circle-outline"
              title="Planning réalisable"
              message="Tous les repas proposés sont couverts en quantité vérifiée par votre stock actuel."
            />
          </View>
        ) : null}

        {/* Compteurs */}
        <View className="mb-3 flex-row flex-wrap gap-2">
          <Badge label={`Prêts (${planPreview.readyCount})`} tone="ready" />
          <Badge label={`Presque prêts (${planPreview.almostReadyCount})`} tone="almost" />
          <Badge label={`À compléter (${planPreview.needsShoppingCount})`} tone="missing" />
        </View>

        {/* Aperçu */}
        <View className="gap-2.5">
          {planPreview.suggestions.map((item) => {
            const badge = FEASIBILITY_BADGE[item.feasibility];
            return (
              <Card key={`${item.mealDate}-${item.mealType}`}>
                <View className="flex-row items-start justify-between gap-2">
                  <View className="flex-1">
                    <Text className="text-xs font-semibold uppercase text-ink-muted dark:text-gray-400">
                      {dayLabelByIso.get(item.mealDate) ?? item.mealDate} ·{' '}
                      {MEAL_TYPE_LABELS[item.mealType]} · {item.servings} port.
                    </Text>
                    <Text className="mt-0.5 text-sm font-bold text-ink dark:text-white">
                      {item.recipeTitle}
                    </Text>
                  </View>
                  <Badge label={badge.label} tone={badge.tone} />
                </View>
                <Text className="mt-1.5 text-xs text-ink-muted dark:text-gray-300">
                  {item.explanation}
                </Text>
              </Card>
            );
          })}
        </View>
      </ScrollView>

      <View className="border-t border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-800">
        <Button
          label={`Valider ces ${planPreview.suggestions.length} repas`}
          icon="sparkles-outline"
          size="lg"
          fullWidth
          disabled={planPreview.suggestions.length === 0}
          isLoading={isSubmitting}
          onPress={handleConfirm}
        />
      </View>
    </View>
  );
}

export function AutoPlanModal({
  visible,
  weekDays,
  recipes,
  pantryItems,
  existingEntries,
  isSubmitting,
  onClose,
  onApply,
}: AutoPlanModalProps) {
  const { theme } = useAppTheme();

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView className="flex-1 bg-gray-50 dark:bg-gray-900">
        <View className="flex-row items-center justify-between border-b border-gray-200 bg-white px-4 py-3.5 dark:border-gray-700 dark:bg-gray-800">
          <View className="flex-1 pr-3">
            <Text className="text-lg font-bold text-ink dark:text-white">
              Planification automatique
            </Text>
            <Text className="text-xs text-ink-muted dark:text-gray-400">
              Propositions issues uniquement de vos recettes publiées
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
          <AutoPlanBody
            weekDays={weekDays}
            recipes={recipes}
            pantryItems={pantryItems}
            existingEntries={existingEntries}
            isSubmitting={isSubmitting}
            onClose={onClose}
            onApply={onApply}
          />
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

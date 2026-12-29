import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, EmptyState, ErrorState } from '@/components/ui';
import type { MealPlan } from '@/domain/entities/planning';
import { useAppTheme } from '@/theme/use-app-theme';

export interface ReusePlanModalProps {
  visible: boolean;
  reusablePlans: readonly MealPlan[];
  hasExistingEntriesInTargetWeek: boolean;
  isSubmitting: boolean;
  onClose: () => void;
  onReuse: (sourcePlan: MealPlan, replaceExisting: boolean) => Promise<void>;
}

export function ReusePlanModal({
  visible,
  reusablePlans,
  hasExistingEntriesInTargetWeek,
  isSubmitting,
  onClose,
  onReuse,
}: ReusePlanModalProps) {
  const { theme } = useAppTheme();
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const handleSelectPlan = async (plan: MealPlan) => {
    setError(null);
    try {
      await onReuse(plan, replaceExisting);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de copier ce planning.');
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView className="flex-1 bg-gray-50 dark:bg-gray-900">
        <View className="flex-row items-center justify-between border-b border-gray-200 bg-white px-4 py-3.5 dark:border-gray-700 dark:bg-gray-800">
          <View className="flex-1 pr-3">
            <Text className="text-lg font-bold text-ink dark:text-white">
              Réutiliser un planning
            </Text>
            <Text className="text-xs text-ink-muted dark:text-gray-400">
              Copiez une semaine précédente sur la semaine affichée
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

        <ScrollView className="flex-1 px-4 pt-4" contentContainerClassName="pb-8">
          {error ? (
            <View className="mb-4">
              <ErrorState message={error} />
            </View>
          ) : null}

          {hasExistingEntriesInTargetWeek && reusablePlans.length > 0 ? (
            <Card className="mb-4 flex-row items-center justify-between">
              <View className="flex-1 pr-3">
                <Text className="text-sm font-semibold text-ink dark:text-white">
                  Remplacer les repas déjà prévus
                </Text>
                <Text className="text-xs text-ink-muted dark:text-gray-400">
                  Désactivez pour fusionner avec la semaine en cours
                </Text>
              </View>
              <Switch
                value={replaceExisting}
                onValueChange={setReplaceExisting}
                trackColor={{ true: theme.accent }}
              />
            </Card>
          ) : null}

          {reusablePlans.length === 0 ? (
            <EmptyState
              icon="calendar-outline"
              title="Aucun planning précédent"
              description="Créez d'abord un planning sur une autre semaine pour pouvoir le dupliquer ensuite."
            />
          ) : (
            <View className="gap-3">
              {reusablePlans.map((plan) => (
                <Card key={plan.id} className="flex-row items-center justify-between gap-3">
                  <View className="flex-1">
                    <Text className="text-sm font-bold text-ink dark:text-white">{plan.name}</Text>
                    <Text className="mt-0.5 text-xs text-ink-muted dark:text-gray-400">
                      Du {plan.startDate} au {plan.endDate}
                    </Text>
                  </View>
                  <Button
                    label="Copier"
                    icon="copy-outline"
                    size="sm"
                    variant="secondary"
                    isLoading={isSubmitting}
                    onPress={() => handleSelectPlan(plan)}
                  />
                </Card>
              ))}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

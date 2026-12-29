import { Ionicons } from '@expo/vector-icons';
import { memo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Badge, Button, Card } from '@/components/ui';
import { INGREDIENT_CATEGORY_LABELS } from '@/domain/entities/ingredient';
import type { PantryItem } from '@/domain/entities/pantry-item';
import { UNIT_LABELS } from '@/domain/entities/unit';
import { evaluateExpiration } from '@/domain/services/pantry-service';
import { useAppTheme } from '@/theme/use-app-theme';

export interface PantryItemCardProps {
  item: PantryItem;
  referenceIsoDate: string;
  isBusy?: boolean | undefined;
  onEdit: (item: PantryItem) => void;
  onMarkDepleted: (item: PantryItem) => void;
  onDelete: (item: PantryItem) => void;
}

function PantryItemCardBase({
  item,
  referenceIsoDate,
  isBusy = false,
  onEdit,
  onMarkDepleted,
  onDelete,
}: PantryItemCardProps) {
  const { theme } = useAppTheme();
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const expiration = evaluateExpiration(item.expirationDate, referenceIsoDate);

  const renderQuantityBadge = () => {
    if (item.quantity.state === 'known') {
      return (
        <Badge label={`${item.quantity.value} ${UNIT_LABELS[item.quantity.unit]}`} tone="ready" />
      );
    }
    if (item.quantity.state === 'unknown') {
      return <Badge label="Présent · quantité inconnue" tone="almost" />;
    }
    return <Badge label="Épuisé" tone="neutral" />;
  };

  const renderExpirationBadge = () => {
    if (item.quantity.state === 'depleted' || !expiration.label) {
      return null;
    }

    if (expiration.urgency === 'expired') {
      return <Badge label={expiration.label} tone="missing" />;
    }
    if (expiration.urgency === 'expiring_today' || expiration.urgency === 'expiring_soon') {
      return <Badge label={expiration.label} tone="almost" />;
    }
    return <Badge label={expiration.label} tone="neutral" />;
  };

  return (
    <Card className={item.quantity.state === 'depleted' ? 'opacity-70' : ''}>
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1 pr-2">
          <Text className="text-base font-bold text-ink dark:text-white">
            {item.ingredientName}
          </Text>
          <Text className="mt-0.5 text-xs text-ink-muted dark:text-gray-400">
            {INGREDIENT_CATEGORY_LABELS[item.ingredientCategory]}
          </Text>
        </View>

        <View className="flex-row items-center gap-1">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Modifier ${item.ingredientName}`}
            disabled={isBusy}
            hitSlop={8}
            onPress={() => onEdit(item)}
            className="h-9 w-9 items-center justify-center rounded-xl bg-gray-100 dark:bg-gray-700"
          >
            <Ionicons name="create-outline" size={18} color={theme.textPrimary} />
          </Pressable>

          {item.quantity.state !== 'depleted' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Marquer ${item.ingredientName} comme épuisé`}
              disabled={isBusy}
              hitSlop={8}
              onPress={() => onMarkDepleted(item)}
              className="h-9 w-9 items-center justify-center rounded-xl bg-gray-100 dark:bg-gray-700"
            >
              <Ionicons name="remove-circle-outline" size={18} color={theme.accent} />
            </Pressable>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Supprimer ${item.ingredientName} du stock`}
            disabled={isBusy}
            hitSlop={8}
            onPress={() => setConfirmingDelete((prev) => !prev)}
            className="h-9 w-9 items-center justify-center rounded-xl bg-gray-100 dark:bg-gray-700"
          >
            <Ionicons name="trash-outline" size={18} color={theme.danger} />
          </Pressable>
        </View>
      </View>

      <View className="mt-3 flex-row flex-wrap items-center gap-2">
        {renderQuantityBadge()}
        {renderExpirationBadge()}
      </View>

      {confirmingDelete ? (
        <View className="mt-3 flex-row items-center justify-between rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 dark:border-red-900 dark:bg-red-950/60">
          <Text className="flex-1 pr-2 text-xs font-medium text-red-900 dark:text-red-200">
            Retirer définitivement « {item.ingredientName} » ?
          </Text>
          <View className="flex-row gap-2">
            <Button
              label="Non"
              size="sm"
              variant="outline"
              onPress={() => setConfirmingDelete(false)}
            />
            <Button
              label="Retirer"
              size="sm"
              variant="danger"
              isLoading={isBusy}
              onPress={() => {
                setConfirmingDelete(false);
                onDelete(item);
              }}
            />
          </View>
        </View>
      ) : null}
    </Card>
  );
}

export const PantryItemCard = memo(PantryItemCardBase);

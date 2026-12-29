import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Badge, BannerNotice, Button, Card, ErrorState } from '@/components/ui';
import type { PantryItem } from '@/domain/entities/pantry-item';
import type { ShoppingListItem } from '@/domain/entities/shopping';
import { buildPantryTransferPreviews } from '@/domain/services/shopping-list-service';
import type { TransferItemAction } from '@/features/shopping/use-shopping';
import { useAppTheme } from '@/theme/use-app-theme';

export interface TransferToPantryModalProps {
  visible: boolean;
  purchasedItems: readonly ShoppingListItem[];
  pantryItems: readonly PantryItem[];
  isSubmitting: boolean;
  onClose: () => void;
  onConfirmTransfer: (
    transfers: TransferItemAction[],
    removeFromListAfterTransfer: boolean,
  ) => Promise<void>;
}

function TransferToPantryBody({
  purchasedItems,
  pantryItems,
  isSubmitting,
  onClose,
  onConfirmTransfer,
}: Omit<TransferToPantryModalProps, 'visible'>) {
  const { theme } = useAppTheme();
  const previews = useMemo(
    () => buildPantryTransferPreviews(purchasedItems, pantryItems),
    [pantryItems, purchasedItems],
  );

  // Par défaut : sélectionner uniquement les transferts sûrs (ne pas écraser une unité incompatible sans action explicite)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const p of previews) {
      if (
        p.status === 'new_known' ||
        p.status === 'new_unknown' ||
        p.status === 'combine_compatible'
      ) {
        initial.add(p.shoppingItem.id);
      }
    }
    return initial;
  });

  const [removeFromList, setRemoveFromList] = useState(true);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const toggleSelection = (itemId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const handleConfirm = async () => {
    const transfers: TransferItemAction[] = [];
    for (const preview of previews) {
      if (!selectedIds.has(preview.shoppingItem.id)) continue;
      if (!preview.shoppingItem.ingredientId) continue;

      transfers.push({
        shoppingItemId: preview.shoppingItem.id,
        ingredientId: preview.shoppingItem.ingredientId,
        quantity: preview.proposedQuantity,
        existingExpirationDate: preview.existingPantryItem?.expirationDate ?? null,
      });
    }

    if (transfers.length === 0) return;

    setSubmitError(null);
    try {
      await onConfirmTransfer(transfers, removeFromList);
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Échec du transfert vers votre stock.');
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

        <View className="mb-4">
          <BannerNotice
            icon="cube-outline"
            title="Confirmation avant ajout au stock"
            message="Vérifiez chaque ligne ci-dessous avant de mettre à jour Mon stock. Les unités incompatibles ne sont jamais fusionnées automatiquement."
          />
        </View>

        <Card className="mb-4 flex-row items-center justify-between">
          <View className="flex-1 pr-3">
            <Text className="text-sm font-semibold text-ink dark:text-white">
              Retirer ces articles de la liste après transfert
            </Text>
            <Text className="text-xs text-ink-muted dark:text-gray-400">
              Évite de les compter une seconde fois plus tard
            </Text>
          </View>
          <Switch
            value={removeFromList}
            onValueChange={setRemoveFromList}
            trackColor={{ true: theme.primary }}
          />
        </Card>

        <View className="gap-2.5">
          {previews.map((preview) => {
            const isCustom = preview.status === 'skip_custom';
            const isIncompatible = preview.status === 'incompatible_units';
            const isSelected = selectedIds.has(preview.shoppingItem.id);

            return (
              <Pressable
                key={preview.shoppingItem.id}
                disabled={isCustom}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isSelected, disabled: isCustom }}
                onPress={() => toggleSelection(preview.shoppingItem.id)}
              >
                <Card
                  className={
                    isCustom ? 'opacity-60' : isSelected ? 'border-brand dark:border-green-500' : ''
                  }
                >
                  <View className="flex-row items-start gap-3">
                    <View className="mt-0.5">
                      <Ionicons
                        name={
                          isCustom
                            ? 'remove-circle-outline'
                            : isSelected
                              ? 'checkbox'
                              : 'square-outline'
                        }
                        size={22}
                        color={
                          isCustom
                            ? theme.textSecondary
                            : isSelected
                              ? theme.primary
                              : theme.textSecondary
                        }
                      />
                    </View>
                    <View className="flex-1">
                      <View className="flex-row items-center justify-between gap-2">
                        <Text className="flex-1 text-sm font-bold text-ink dark:text-white">
                          {preview.shoppingItem.displayName}
                        </Text>
                        {isIncompatible ? (
                          <Badge label="Remplacer ?" tone="almost" />
                        ) : preview.status === 'combine_compatible' ? (
                          <Badge label="Cumul" tone="ready" />
                        ) : isCustom ? (
                          <Badge label="Libre" tone="neutral" />
                        ) : (
                          <Badge label="Nouveau" tone="ready" />
                        )}
                      </View>
                      <Text className="mt-1 text-xs text-ink-muted dark:text-gray-300">
                        {preview.message}
                      </Text>
                    </View>
                  </View>
                </Card>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <View className="border-t border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-800">
        <Button
          label={`Ajouter ${selectedIds.size} article(s) à Mon stock`}
          icon="checkmark-circle-outline"
          size="lg"
          fullWidth
          disabled={selectedIds.size === 0}
          isLoading={isSubmitting}
          onPress={handleConfirm}
        />
      </View>
    </View>
  );
}

export function TransferToPantryModal({
  visible,
  purchasedItems,
  pantryItems,
  isSubmitting,
  onClose,
  onConfirmTransfer,
}: TransferToPantryModalProps) {
  const { theme } = useAppTheme();

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView className="flex-1 bg-gray-50 dark:bg-gray-900">
        <View className="flex-row items-center justify-between border-b border-gray-200 bg-white px-4 py-3.5 dark:border-gray-700 dark:bg-gray-800">
          <Text className="text-lg font-bold text-ink dark:text-white">
            Transférer vers Mon stock
          </Text>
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
          <TransferToPantryBody
            key={purchasedItems.map((i) => i.id).join(',')}
            purchasedItems={purchasedItems}
            pantryItems={pantryItems}
            isSubmitting={isSubmitting}
            onClose={onClose}
            onConfirmTransfer={onConfirmTransfer}
          />
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

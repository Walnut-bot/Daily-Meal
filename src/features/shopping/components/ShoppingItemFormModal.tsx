import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, ErrorState, FilterChip, TextField } from '@/components/ui';
import type { Ingredient, IngredientCategory } from '@/domain/entities/ingredient';
import type { ShoppingListItem } from '@/domain/entities/shopping';
import { ALL_UNITS, UNIT_LABELS } from '@/domain/entities/unit';
import { IngredientAutocompleteModal } from '@/features/recipes/components/IngredientAutocompleteModal';
import { parseFrenchDecimal } from '@/lib/validation/recipe.schema';
import {
  type ShoppingItemFormValues,
  shoppingItemFormSchema,
} from '@/lib/validation/shopping.schema';
import { generateClientUuid } from '@/lib/utils/uuid';
import { useAppTheme } from '@/theme/use-app-theme';

export interface ShoppingItemFormModalProps {
  visible: boolean;
  userId: string;
  editingItem: ShoppingListItem | null;
  isSubmitting: boolean;
  onClose: () => void;
  onSave: (item: ShoppingListItem) => Promise<void>;
  onDelete?: ((itemId: string) => Promise<void>) | undefined;
}

function ShoppingItemFormBody({
  userId,
  editingItem,
  isSubmitting,
  onClose,
  onSave,
  onDelete,
}: Omit<ShoppingItemFormModalProps, 'visible'>) {
  const [selectedCategory, setSelectedCategory] = useState<IngredientCategory>(
    editingItem?.category ?? 'other',
  );
  const [isIngredientPickerOpen, setIsIngredientPickerOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<ShoppingItemFormValues>({
    resolver: zodResolver(shoppingItemFormSchema),
    defaultValues: {
      ingredientId: editingItem?.ingredientId ?? null,
      label: editingItem?.displayName ?? '',
      quantityText:
        editingItem?.quantity !== null && editingItem ? String(editingItem.quantity) : '',
      unit: editingItem?.unit ?? null,
    },
  });

  const watchedIngredientId = useWatch({ control, name: 'ingredientId' });
  const watchedUnit = useWatch({ control, name: 'unit' });

  const handleSelectIngredient = (ingredient: Ingredient) => {
    setValue('ingredientId', ingredient.id, { shouldValidate: true });
    setValue('label', ingredient.name, { shouldValidate: true });
    setSelectedCategory(ingredient.category);
    if (!watchedUnit && ingredient.defaultUnit) {
      setValue('unit', ingredient.defaultUnit, { shouldValidate: true });
    }
    setIsIngredientPickerOpen(false);
  };

  const onValidSubmit = async (values: ShoppingItemFormValues) => {
    setSubmitError(null);
    const parsedQty = parseFrenchDecimal(values.quantityText);
    const nowIso = new Date().toISOString();

    const item: ShoppingListItem = {
      id: editingItem?.id ?? generateClientUuid(),
      userId,
      ingredientId: values.ingredientId,
      customLabel: values.ingredientId ? null : values.label.trim(),
      displayName: values.label.trim(),
      category: values.ingredientId ? selectedCategory : 'other',
      quantity: parsedQty,
      unit: parsedQty !== null ? values.unit : null,
      isPurchased: editingItem?.isPurchased ?? false,
      createdAt: editingItem?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };

    try {
      await onSave(item);
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Impossible d'enregistrer cet article.");
    }
  };

  const handleDelete = async () => {
    if (!editingItem || !onDelete) return;
    setSubmitError(null);
    try {
      await onDelete(editingItem.id);
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Impossible de supprimer cet article.');
    }
  };

  return (
    <View className="flex-1">
      <ScrollView
        className="flex-1 px-4 pt-4"
        contentContainerClassName="pb-8"
        keyboardShouldPersistTaps="handled"
      >
        {submitError ? (
          <View className="mb-4">
            <ErrorState message={submitError} />
          </View>
        ) : null}

        <Card className="mb-4">
          <Text className="mb-2 text-sm font-bold text-ink dark:text-white">Article à acheter</Text>

          <View className="mb-3 flex-row gap-2">
            <Button
              label={watchedIngredientId ? 'Changer l’ingrédient lié' : 'Choisir dans le catalogue'}
              icon="search-outline"
              size="sm"
              variant="secondary"
              onPress={() => setIsIngredientPickerOpen(true)}
            />
            {watchedIngredientId ? (
              <Button
                label="Passer en libre"
                size="sm"
                variant="ghost"
                onPress={() => {
                  setValue('ingredientId', null);
                  setSelectedCategory('other');
                }}
              />
            ) : null}
          </View>

          <Controller
            control={control}
            name="label"
            render={({ field: { onChange, onBlur, value } }) => (
              <TextField
                label={watchedIngredientId ? "Nom d'ingrédient lié" : 'Libellé libre'}
                requiredMark
                placeholder="Ex. Tomates, papier cuisson, savon..."
                helperText={
                  watchedIngredientId
                    ? 'Lié au référentiel : pourra être transféré automatiquement dans Mon stock après achat.'
                    : 'Article libre : ne sera pas ajouté au stock automatiquement.'
                }
                editable={!watchedIngredientId}
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={errors.label?.message}
              />
            )}
          />
        </Card>

        <Card className="mb-6">
          <Text className="mb-2 text-sm font-bold text-ink dark:text-white">
            Quantité (facultative)
          </Text>
          <Controller
            control={control}
            name="quantityText"
            render={({ field: { onChange, onBlur, value } }) => (
              <TextField
                label="Quantité"
                placeholder="Ex. 500 ou 1,5"
                keyboardType="decimal-pad"
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={errors.quantityText?.message}
              />
            )}
          />

          <Text className="mb-2 text-sm font-medium text-ink dark:text-gray-200">Unité</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-2 pb-1"
          >
            <FilterChip
              label="Aucune"
              selected={watchedUnit === null}
              onPress={() => setValue('unit', null, { shouldValidate: true })}
            />
            {ALL_UNITS.map((unit) => (
              <FilterChip
                key={unit}
                label={UNIT_LABELS[unit]}
                selected={watchedUnit === unit}
                onPress={() => setValue('unit', unit, { shouldValidate: true })}
              />
            ))}
          </ScrollView>
          {errors.unit?.message ? (
            <Text className="mt-1 text-xs text-red-600 dark:text-red-400">
              {errors.unit.message}
            </Text>
          ) : null}
        </Card>
      </ScrollView>

      <View className="gap-2 border-t border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-800">
        <Button
          label={editingItem ? 'Enregistrer les modifications' : 'Ajouter à ma liste'}
          icon="checkmark-circle-outline"
          size="lg"
          fullWidth
          isLoading={isSubmitting}
          onPress={handleSubmit(onValidSubmit)}
        />
        {editingItem && onDelete ? (
          <Button
            label="Supprimer cet article"
            icon="trash-outline"
            variant="danger"
            fullWidth
            disabled={isSubmitting}
            onPress={handleDelete}
          />
        ) : null}
      </View>

      <IngredientAutocompleteModal
        visible={isIngredientPickerOpen}
        onClose={() => setIsIngredientPickerOpen(false)}
        onSelectIngredient={handleSelectIngredient}
      />
    </View>
  );
}

export function ShoppingItemFormModal({
  visible,
  userId,
  editingItem,
  isSubmitting,
  onClose,
  onSave,
  onDelete,
}: ShoppingItemFormModalProps) {
  const { theme } = useAppTheme();

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView className="flex-1 bg-gray-50 dark:bg-gray-900">
        <View className="flex-row items-center justify-between border-b border-gray-200 bg-white px-4 py-3.5 dark:border-gray-700 dark:bg-gray-800">
          <Text className="text-lg font-bold text-ink dark:text-white">
            {editingItem ? "Modifier l'article" : 'Ajouter un article'}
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
          <ShoppingItemFormBody
            key={editingItem?.id ?? 'new'}
            userId={userId}
            editingItem={editingItem}
            isSubmitting={isSubmitting}
            onClose={onClose}
            onSave={onSave}
            onDelete={onDelete}
          />
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

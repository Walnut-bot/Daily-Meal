import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BannerNotice, Button, Card, ErrorState, FilterChip, TextField } from '@/components/ui';
import type { PantryItem, PantryQuantity } from '@/domain/entities/pantry-item';
import { ALL_UNITS, type MeasurementUnit, UNIT_LABELS } from '@/domain/entities/unit';
import type { UpsertPantryItemInput } from '@/domain/ports/pantry-repository';
import {
  addDaysToIsoDate,
  combineKnownPantryQuantities,
  formatIsoDateToFrench,
  parseFlexibleExpirationDate,
} from '@/domain/services/pantry-service';
import {
  type PantryItemFormValues,
  pantryItemFormSchema,
  type PantryQuantityStateOption,
} from '@/lib/validation/pantry.schema';
import { parseFrenchDecimal } from '@/lib/validation/recipe.schema';
import { useAppTheme } from '@/theme/use-app-theme';

export interface PantryFormTarget {
  ingredientId: string;
  ingredientName: string;
  defaultUnit: MeasurementUnit | null;
  existingItem: PantryItem | null;
  isDirectEdit: boolean;
}

export interface PantryItemFormModalProps {
  visible: boolean;
  target: PantryFormTarget | null;
  isSubmitting: boolean;
  onClose: () => void;
  onSave: (payload: Omit<UpsertPantryItemInput, 'userId'>) => Promise<void>;
}

const STATE_OPTIONS: readonly {
  id: PantryQuantityStateOption;
  label: string;
  hint: string;
}[] = [
  {
    id: 'known',
    label: 'Quantité connue',
    hint: 'Indiquez la quantité exacte et son unité normalisée.',
  },
  {
    id: 'unknown',
    label: 'Quantité inconnue',
    hint: "L'ingrédient est présent chez vous, mais sans mesure précise.",
  },
  {
    id: 'depleted',
    label: 'Épuisé',
    hint: 'Produit terminé : conservé pour mémoire sans compter comme disponible.',
  },
];

const EXPIRATION_SHORTCUTS: readonly { label: string; days: number }[] = [
  { label: '+3 j', days: 3 },
  { label: '+7 j', days: 7 },
  { label: '+14 j', days: 14 },
  { label: '+30 j', days: 30 },
];

interface PantryItemFormBodyProps {
  target: PantryFormTarget;
  isSubmitting: boolean;
  onClose: () => void;
  onSave: (payload: Omit<UpsertPantryItemInput, 'userId'>) => Promise<void>;
}

function buildInitialValues(target: PantryFormTarget): PantryItemFormValues {
  const existing = target.existingItem;
  if (existing && target.isDirectEdit) {
    return {
      ingredientId: target.ingredientId,
      ingredientName: target.ingredientName,
      quantityState: existing.quantity.state,
      quantityText: existing.quantity.state === 'known' ? String(existing.quantity.value) : '',
      unit:
        existing.quantity.state === 'known'
          ? existing.quantity.unit
          : (target.defaultUnit ?? 'piece'),
      expirationDateText: existing.expirationDate
        ? formatIsoDateToFrench(existing.expirationDate)
        : '',
    };
  }

  return {
    ingredientId: target.ingredientId,
    ingredientName: target.ingredientName,
    quantityState: 'known',
    quantityText: '',
    unit:
      existing?.quantity.state === 'known'
        ? existing.quantity.unit
        : (target.defaultUnit ?? 'piece'),
    expirationDateText: existing?.expirationDate
      ? formatIsoDateToFrench(existing.expirationDate)
      : '',
  };
}

function PantryItemFormBody({ target, isSubmitting, onClose, onSave }: PantryItemFormBodyProps) {
  const [updateMode, setUpdateMode] = useState<'replace' | 'combine'>(() =>
    !target.isDirectEdit && target.existingItem?.quantity.state === 'known' ? 'combine' : 'replace',
  );
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<PantryItemFormValues>({
    resolver: zodResolver(pantryItemFormSchema),
    defaultValues: buildInitialValues(target),
  });

  const watchedState = useWatch({ control, name: 'quantityState' });
  const watchedUnit = useWatch({ control, name: 'unit' });

  const activeStateHint = STATE_OPTIONS.find((opt) => opt.id === watchedState)?.hint ?? '';

  const applyQuickExpiration = (days: number) => {
    const iso = addDaysToIsoDate(new Date(), days);
    setValue('expirationDateText', formatIsoDateToFrench(iso), { shouldValidate: true });
  };

  const onValidSubmit = async (values: PantryItemFormValues) => {
    setSubmitError(null);

    const parsedDate = parseFlexibleExpirationDate(values.expirationDateText);
    if (parsedDate === 'INVALID') {
      setSubmitError('La date de péremption saisie est invalide.');
      return;
    }

    let finalQuantity: PantryQuantity;

    if (values.quantityState === 'depleted') {
      finalQuantity = { state: 'depleted' };
    } else if (values.quantityState === 'unknown') {
      finalQuantity = { state: 'unknown' };
    } else {
      const numericVal = parseFrenchDecimal(values.quantityText);
      if (numericVal === null || values.unit === null) {
        setSubmitError('Veuillez saisir une quantité positive et une unité valide.');
        return;
      }

      if (
        !target.isDirectEdit &&
        target.existingItem?.quantity.state === 'known' &&
        updateMode === 'combine'
      ) {
        const mergedResult = combineKnownPantryQuantities(target.existingItem.quantity, {
          value: numericVal,
          unit: values.unit,
        });

        if (!mergedResult.ok) {
          setSubmitError(
            `${mergedResult.message} Choisissez « Remplacer le stock actuel » ou utilisez une unité compatible (${UNIT_LABELS[mergedResult.existingUnit]}).`,
          );
          return;
        }
        finalQuantity = mergedResult.merged;
      } else {
        finalQuantity = {
          state: 'known',
          value: numericVal,
          unit: values.unit,
        };
      }
    }

    try {
      await onSave({
        ingredientId: values.ingredientId,
        quantity: finalQuantity,
        expirationDate: parsedDate,
      });
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Impossible d'enregistrer cet ingrédient.",
      );
    }
  };

  return (
    <ScrollView
      className="flex-1 px-4 pt-4"
      contentContainerClassName="pb-10"
      keyboardShouldPersistTaps="handled"
    >
      {submitError ? (
        <View className="mb-4">
          <ErrorState message={submitError} />
        </View>
      ) : null}

      {!target.isDirectEdit && target.existingItem ? (
        <View className="mb-4">
          <BannerNotice
            icon="information-circle-outline"
            title={`Déjà présent dans votre stock${
              target.existingItem.quantity.state === 'known'
                ? ` (${target.existingItem.quantity.value} ${UNIT_LABELS[target.existingItem.quantity.unit]})`
                : target.existingItem.quantity.state === 'unknown'
                  ? ' (quantité inconnue)'
                  : ' (marqué épuisé)'
            }`}
            message={
              target.existingItem.quantity.state === 'known'
                ? 'Voulez-vous additionner cette nouvelle quantité au stock existant (unités compatibles uniquement) ou remplacer la valeur ?'
                : 'Enregistrer mettra à jour la fiche existante de cet ingrédient.'
            }
          />

          {target.existingItem.quantity.state === 'known' && watchedState === 'known' ? (
            <View className="mt-2.5 flex-row gap-2">
              <FilterChip
                label="Cumuler au stock"
                selected={updateMode === 'combine'}
                onPress={() => setUpdateMode('combine')}
              />
              <FilterChip
                label="Remplacer le stock actuel"
                selected={updateMode === 'replace'}
                onPress={() => setUpdateMode('replace')}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      {/* 1. État de disponibilité */}
      <Card className="mb-4">
        <Text className="mb-2 text-sm font-bold text-ink dark:text-white">
          Disponibilité de l&apos;ingrédient
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {STATE_OPTIONS.map((opt) => (
            <FilterChip
              key={opt.id}
              label={opt.label}
              selected={watchedState === opt.id}
              onPress={() => setValue('quantityState', opt.id, { shouldValidate: true })}
            />
          ))}
        </View>
        <Text className="mt-2 text-xs text-ink-muted dark:text-gray-400">{activeStateHint}</Text>

        {watchedState === 'known' ? (
          <View className="mt-4 border-t border-gray-100 pt-4 dark:border-gray-700">
            <Controller
              control={control}
              name="quantityText"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextField
                  label="Quantité disponible"
                  requiredMark
                  placeholder="Ex. 500 ou 1,5"
                  keyboardType="decimal-pad"
                  value={value}
                  onBlur={onBlur}
                  onChangeText={onChange}
                  error={errors.quantityText?.message}
                />
              )}
            />

            <Text className="mb-2 text-sm font-medium text-ink dark:text-gray-200">
              Unité normalisée <Text className="text-red-500">*</Text>
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-2 pb-1"
            >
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
          </View>
        ) : null}
      </Card>

      {/* 2. Date de péremption (facultative) */}
      <Card className="mb-6">
        <Controller
          control={control}
          name="expirationDateText"
          render={({ field: { onChange, onBlur, value } }) => (
            <TextField
              label="Date de péremption (facultative)"
              placeholder="JJ/MM/AAAA (ex. 15/01/2027)"
              helperText="Laissez vide pour les produits secs sans date critique (riz, sel, conserves longues...)."
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.expirationDateText?.message}
            />
          )}
        />

        <View className="flex-row flex-wrap items-center gap-2">
          {EXPIRATION_SHORTCUTS.map((sc) => (
            <FilterChip
              key={sc.days}
              label={sc.label}
              selected={false}
              onPress={() => applyQuickExpiration(sc.days)}
            />
          ))}
          <FilterChip
            label="Effacer la date"
            selected={false}
            onPress={() => setValue('expirationDateText', '', { shouldValidate: true })}
          />
        </View>
      </Card>

      <Button
        label="Enregistrer dans mon stock"
        icon="checkmark-circle-outline"
        size="lg"
        fullWidth
        isLoading={isSubmitting}
        onPress={handleSubmit(onValidSubmit)}
      />
    </ScrollView>
  );
}

export function PantryItemFormModal({
  visible,
  target,
  isSubmitting,
  onClose,
  onSave,
}: PantryItemFormModalProps) {
  const { theme } = useAppTheme();

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView className="flex-1 bg-gray-50 dark:bg-gray-900">
        <View className="flex-row items-center justify-between border-b border-gray-200 bg-white px-4 py-3.5 dark:border-gray-700 dark:bg-gray-800">
          <View className="flex-1 pr-3">
            <Text className="text-lg font-bold text-ink dark:text-white" numberOfLines={1}>
              {target?.isDirectEdit ? 'Modifier le stock' : 'Ajouter à mon stock'}
            </Text>
            {target ? (
              <Text className="text-xs font-semibold text-brand dark:text-green-400">
                {target.ingredientName}
              </Text>
            ) : null}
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

        {target ? (
          <PantryItemFormBody
            key={`${target.ingredientId}-${target.isDirectEdit ? 'edit' : 'add'}-${target.existingItem?.updatedAt ?? 'new'}`}
            target={target}
            isSubmitting={isSubmitting}
            onClose={onClose}
            onSave={onSave}
          />
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { Badge, type BadgeTone, Button, Card, FilterChip, TextField } from '@/components/ui';
import { INGREDIENT_CATEGORIES, INGREDIENT_CATEGORY_LABELS } from '@/domain/entities/ingredient';
import type { PantryItem } from '@/domain/entities/pantry-item';
import {
  type ReviewableScanItem,
  SCAN_CONFIDENCE_LABELS,
  type ScanConfidence,
} from '@/domain/entities/stock-scan';
import { ALL_UNITS, UNIT_LABELS } from '@/domain/entities/unit';
import { useAppTheme } from '@/theme/use-app-theme';

export interface DetectedIngredientRowProps {
  item: ReviewableScanItem;
  existingPantryItem: PantryItem | undefined;
  onChange: (updated: ReviewableScanItem) => void;
  onOpenReplaceIngredient: (localId: string) => void;
  onRemove: (localId: string) => void;
}

const CONFIDENCE_TONE: Record<ScanConfidence, BadgeTone> = {
  high: 'ready',
  medium: 'almost',
  low: 'missing',
};

export function DetectedIngredientRow({
  item,
  existingPantryItem,
  onChange,
  onOpenReplaceIngredient,
  onRemove,
}: DetectedIngredientRowProps) {
  const { theme } = useAppTheme();

  const displayName = item.matchedIngredient?.name ?? item.detectedName;
  const hasExistingKnown = existingPantryItem?.quantity.state === 'known';

  return (
    <Card
      className={
        item.selected
          ? item.isUncertain
            ? 'border-orange-300 dark:border-orange-700'
            : 'border-brand/60 dark:border-green-600'
          : 'opacity-70'
      }
    >
      {/* En-tête : Checkbox confirmation + Nom + Supprimer */}
      <View className="flex-row items-start justify-between gap-2">
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={`Inclure ${displayName}`}
          accessibilityState={{ checked: item.selected }}
          onPress={() => onChange({ ...item, selected: !item.selected })}
          className="flex-1 flex-row items-start gap-2.5 pr-2"
        >
          <Ionicons
            name={item.selected ? 'checkbox' : 'square-outline'}
            size={22}
            color={item.selected ? theme.primary : theme.textSecondary}
            style={{ marginTop: 1 }}
          />
          <View className="flex-1">
            <Text className="text-base font-bold text-ink dark:text-white">{displayName}</Text>
            {item.matchedIngredient && item.matchSource === 'alias_exact' ? (
              <Text className="text-xs text-ink-muted dark:text-gray-400">
                Détecté comme « {item.detectedName} »
              </Text>
            ) : null}
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Ignorer ${displayName}`}
          hitSlop={8}
          onPress={() => onRemove(item.localId)}
          className="p-1"
        >
          <Ionicons name="close-outline" size={20} color={theme.textSecondary} />
        </Pressable>
      </View>

      {/* Badges de fiabilité & correspondance */}
      <View className="mt-2.5 flex-row flex-wrap items-center gap-2">
        <Badge
          label={SCAN_CONFIDENCE_LABELS[item.confidence]}
          tone={CONFIDENCE_TONE[item.confidence]}
        />
        {item.matchedIngredient ? (
          <Badge
            label={item.matchedIngredient.userId !== null ? 'Ingrédient personnel' : 'Au catalogue'}
            tone="ready"
          />
        ) : (
          <Badge label="Absent du catalogue" tone="draft" />
        )}
        {hasExistingKnown && existingPantryItem?.quantity.state === 'known' ? (
          <Badge
            label={`Déjà en stock : ${existingPantryItem.quantity.value} ${UNIT_LABELS[existingPantryItem.quantity.unit]}`}
            tone="neutral"
          />
        ) : null}
      </View>

      {/* Correction du rapprochement ou création personnelle */}
      <View className="mt-3 flex-row flex-wrap gap-2">
        <Button
          label={item.matchedIngredient ? 'Changer d’ingrédient' : 'Associer au catalogue'}
          icon="swap-horizontal-outline"
          size="sm"
          variant="outline"
          onPress={() => onOpenReplaceIngredient(item.localId)}
        />
      </View>

      {/* Édition détaillée lorsque l'élément est coché */}
      {item.selected ? (
        <View className="mt-3 border-t border-gray-100 pt-3 dark:border-gray-700">
          {/* Si absent du catalogue : nom + catégorie du futur ingrédient personnel */}
          {!item.matchedIngredient ? (
            <View className="mb-3">
              <TextField
                label="Nom du nouvel ingrédient personnel"
                requiredMark
                value={item.detectedName}
                onChangeText={(txt) => onChange({ ...item, detectedName: txt })}
                placeholder="Ex. Sauce pimentée maison"
              />
              <Text className="mb-1.5 text-xs font-semibold text-ink dark:text-gray-200">
                Rayon / catégorie
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerClassName="gap-1.5 pb-1"
              >
                {INGREDIENT_CATEGORIES.map((cat) => (
                  <FilterChip
                    key={cat}
                    label={INGREDIENT_CATEGORY_LABELS[cat]}
                    selected={item.newIngredientCategory === cat}
                    onPress={() => onChange({ ...item, newIngredientCategory: cat })}
                  />
                ))}
              </ScrollView>
            </View>
          ) : null}

          {/* Choix quantité connue / inconnue */}
          <Text className="mb-1.5 text-xs font-semibold text-ink dark:text-gray-200">Quantité</Text>
          <View className="mb-2 flex-row gap-2">
            <FilterChip
              label="Quantité inconnue"
              selected={item.quantityState === 'unknown'}
              onPress={() => onChange({ ...item, quantityState: 'unknown', quantityText: '' })}
            />
            <FilterChip
              label="Quantité connue"
              selected={item.quantityState === 'known'}
              onPress={() =>
                onChange({
                  ...item,
                  quantityState: 'known',
                  unit: item.unit ?? item.matchedIngredient?.defaultUnit ?? 'piece',
                })
              }
            />
          </View>

          {item.quantityState === 'known' ? (
            <View className="mt-1">
              <TextField
                label="Valeur"
                requiredMark
                placeholder="Ex. 4 ou 500"
                keyboardType="decimal-pad"
                value={item.quantityText}
                onChangeText={(txt) => onChange({ ...item, quantityText: txt })}
              />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerClassName="gap-1.5 pb-2"
              >
                {ALL_UNITS.map((unit) => (
                  <FilterChip
                    key={unit}
                    label={UNIT_LABELS[unit]}
                    selected={item.unit === unit}
                    onPress={() => onChange({ ...item, unit })}
                  />
                ))}
              </ScrollView>

              {hasExistingKnown ? (
                <View className="mt-2">
                  <Text className="mb-1.5 text-xs font-semibold text-ink dark:text-gray-200">
                    Cet ingrédient est déjà en stock :
                  </Text>
                  <View className="flex-row gap-2">
                    <FilterChip
                      label="Cumuler"
                      selected={item.mergeStrategy === 'combine'}
                      onPress={() => onChange({ ...item, mergeStrategy: 'combine' })}
                    />
                    <FilterChip
                      label="Remplacer"
                      selected={item.mergeStrategy === 'replace'}
                      onPress={() => onChange({ ...item, mergeStrategy: 'replace' })}
                    />
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

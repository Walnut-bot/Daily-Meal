import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  ErrorState,
  FilterChip,
  ScreenContainer,
  SectionHeader,
  TextField,
} from '@/components/ui';
import type { Ingredient } from '@/domain/entities/ingredient';
import { DIFFICULTY_LABELS, DIFFICULTY_LEVELS, type Recipe } from '@/domain/entities/recipe';
import { ALL_UNITS, UNIT_LABELS } from '@/domain/entities/unit';
import type { RecipeImageChange, UpsertRecipeInput } from '@/domain/ports/recipe-repository';
import { pickImageFromLibrary, takePhotoWithCamera } from '@/lib/images/image-preparation';
import {
  baseRecipeFormSchema,
  parseFrenchDecimal,
  type RecipeFormValues,
} from '@/lib/validation/recipe.schema';
import { useAppTheme } from '@/theme/use-app-theme';

import { IngredientAutocompleteModal } from './IngredientAutocompleteModal';

export interface RecipeFormProps {
  initialRecipe?: Recipe | undefined;
  submitError?: string | null | undefined;
  isSubmitting: boolean;
  onSubmitRecipe: (payload: Omit<UpsertRecipeInput, 'userId'>) => Promise<void>;
}

export function RecipeForm({
  initialRecipe,
  submitError,
  isSubmitting,
  onSubmitRecipe,
}: RecipeFormProps) {
  const { theme } = useAppTheme();
  const [isIngredientModalOpen, setIsIngredientModalOpen] = useState(false);
  const [imagePreviewUri, setImagePreviewUri] = useState<string | null>(
    initialRecipe?.imageUrl ?? null,
  );
  const [imageChange, setImageChange] = useState<RecipeImageChange>({ kind: 'keep' });
  const [localMediaError, setLocalMediaError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<RecipeFormValues>({
    resolver: zodResolver(baseRecipeFormSchema),
    defaultValues: {
      title: initialRecipe?.title ?? '',
      description: initialRecipe?.description ?? '',
      preparationTimeText:
        initialRecipe?.preparationTimeMinutes !== null &&
        initialRecipe?.preparationTimeMinutes !== undefined
          ? String(initialRecipe.preparationTimeMinutes)
          : '',
      cookingTimeText:
        initialRecipe?.cookingTimeMinutes !== null &&
        initialRecipe?.cookingTimeMinutes !== undefined
          ? String(initialRecipe.cookingTimeMinutes)
          : '',
      servingsText:
        initialRecipe?.servings !== null && initialRecipe?.servings !== undefined
          ? String(initialRecipe.servings)
          : '4',
      difficulty: initialRecipe?.difficulty ?? 'easy',
      ingredients:
        initialRecipe?.ingredients.map((ing) => ({
          ingredientId: ing.ingredientId,
          ingredientName: ing.ingredientName,
          quantityText: ing.quantity !== null ? String(ing.quantity) : '',
          unit: ing.unit,
          isOptional: ing.isOptional,
        })) ?? [],
      steps:
        initialRecipe && initialRecipe.instructions.length > 0
          ? initialRecipe.instructions.map((s) => ({ instruction: s.instruction }))
          : [{ instruction: '' }],
      isDraft: initialRecipe?.isDraft ?? false,
    },
  });

  const ingredientsArray = useFieldArray({
    control,
    name: 'ingredients',
  });

  const stepsArray = useFieldArray({
    control,
    name: 'steps',
  });

  const watchedIngredients = useWatch({ control, name: 'ingredients' });
  const watchedDifficulty = useWatch({ control, name: 'difficulty' });

  const handleSelectIngredient = (ingredient: Ingredient) => {
    ingredientsArray.append({
      ingredientId: ingredient.id,
      ingredientName: ingredient.name,
      quantityText: '',
      unit: ingredient.defaultUnit,
      isOptional: false,
    });
  };

  const handlePickFromLibrary = async () => {
    setLocalMediaError(null);
    try {
      const uri = await pickImageFromLibrary();
      if (uri) {
        setImagePreviewUri(uri);
        setImageChange({ kind: 'upload', localUri: uri });
      }
    } catch (err) {
      setLocalMediaError(err instanceof Error ? err.message : 'Erreur lors du choix de la photo.');
    }
  };

  const handleTakePhoto = async () => {
    setLocalMediaError(null);
    try {
      const uri = await takePhotoWithCamera();
      if (uri) {
        setImagePreviewUri(uri);
        setImageChange({ kind: 'upload', localUri: uri });
      }
    } catch (err) {
      setLocalMediaError(err instanceof Error ? err.message : 'Erreur avec la caméra.');
    }
  };

  const handleRemovePhoto = () => {
    setImagePreviewUri(null);
    setImageChange({ kind: 'remove' });
  };

  const buildPayloadAndSend = async (values: RecipeFormValues) => {
    const prepMinutes = values.preparationTimeText.trim()
      ? Number.parseInt(values.preparationTimeText.trim(), 10)
      : null;
    const cookMinutes = values.cookingTimeText.trim()
      ? Number.parseInt(values.cookingTimeText.trim(), 10)
      : null;
    const servings = values.servingsText.trim()
      ? Number.parseInt(values.servingsText.trim(), 10)
      : null;

    const cleanSteps = values.steps
      .map((s) => s.instruction.trim())
      .filter((text) => text.length > 0)
      .map((instruction, index) => ({ order: index + 1, instruction }));

    const cleanIngredients = values.ingredients.map((ing) => ({
      ingredientId: ing.ingredientId,
      quantity: parseFrenchDecimal(ing.quantityText),
      unit: ing.unit,
      isOptional: ing.isOptional,
    }));

    await onSubmitRecipe({
      id: initialRecipe?.id,
      title: values.title.trim(),
      description: values.description.trim() || null,
      preparationTimeMinutes: prepMinutes,
      cookingTimeMinutes: cookMinutes,
      servings,
      difficulty: values.difficulty,
      instructions: cleanSteps,
      ingredients: cleanIngredients,
      isDraft: values.isDraft,
      imageChange,
    });
  };

  const triggerSave = (asDraft: boolean) => {
    setValue('isDraft', asDraft, { shouldValidate: false });
    void handleSubmit(buildPayloadAndSend)();
  };

  return (
    <ScreenContainer withKeyboardAvoiding>
      {submitError || localMediaError ? (
        <View className="mb-4">
          <ErrorState message={submitError ?? localMediaError ?? 'Une erreur est survenue.'} />
        </View>
      ) : null}

      {/* Section 1 : Informations principales */}
      <View className="mb-6">
        <SectionHeader
          title="Informations générales"
          subtitle="Nom, description, durée, portions et niveau de difficulté"
        />
        <Card>
          <Controller
            control={control}
            name="title"
            render={({ field: { onChange, onBlur, value } }) => (
              <TextField
                label="Nom de la recette"
                requiredMark
                placeholder="Ex. Riz sauté au poulet et légumes"
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={errors.title?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="description"
            render={({ field: { onChange, onBlur, value } }) => (
              <TextField
                label="Description (facultative)"
                placeholder="Astuce personnelle, accompagnement..."
                multiline
                numberOfLines={3}
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={errors.description?.message}
              />
            )}
          />

          <View className="flex-row gap-3">
            <View className="flex-1">
              <Controller
                control={control}
                name="preparationTimeText"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextField
                    label="Préparation (min)"
                    placeholder="15"
                    keyboardType="number-pad"
                    value={value}
                    onBlur={onBlur}
                    onChangeText={onChange}
                    error={errors.preparationTimeText?.message}
                  />
                )}
              />
            </View>
            <View className="flex-1">
              <Controller
                control={control}
                name="cookingTimeText"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextField
                    label="Cuisson (min)"
                    placeholder="20"
                    keyboardType="number-pad"
                    value={value}
                    onBlur={onBlur}
                    onChangeText={onChange}
                    error={errors.cookingTimeText?.message}
                  />
                )}
              />
            </View>
          </View>

          <Controller
            control={control}
            name="servingsText"
            render={({ field: { onChange, onBlur, value } }) => (
              <TextField
                label="Nombre de portions"
                requiredMark
                placeholder="4"
                keyboardType="number-pad"
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={errors.servingsText?.message}
              />
            )}
          />

          <Text className="mb-2 text-sm font-medium text-ink dark:text-gray-200">
            Difficulté <Text className="text-red-500">*</Text>
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {DIFFICULTY_LEVELS.map((level) => (
              <FilterChip
                key={level}
                label={DIFFICULTY_LABELS[level]}
                selected={watchedDifficulty === level}
                onPress={() => setValue('difficulty', level, { shouldValidate: true })}
              />
            ))}
          </View>
          {errors.difficulty?.message ? (
            <Text className="mt-1.5 text-xs text-red-600 dark:text-red-400">
              {errors.difficulty.message}
            </Text>
          ) : null}
        </Card>
      </View>

      {/* Section 2 : Photo facultative */}
      <View className="mb-6">
        <SectionHeader
          title="Photo du plat (facultative)"
          subtitle="Stockée dans votre espace privé sécurisé"
        />
        <Card>
          {imagePreviewUri ? (
            <View className="mb-3 overflow-hidden rounded-xl">
              <Image
                source={{ uri: imagePreviewUri }}
                accessibilityLabel="Aperçu de la photo de la recette"
                className="h-44 w-full bg-gray-100 dark:bg-gray-700"
                resizeMode="cover"
              />
            </View>
          ) : null}

          <View className="flex-row flex-wrap gap-2.5">
            <Button
              label="Galerie"
              icon="images-outline"
              size="sm"
              variant="outline"
              onPress={() => void handlePickFromLibrary()}
            />
            <Button
              label="Prendre une photo"
              icon="camera-outline"
              size="sm"
              variant="outline"
              onPress={() => void handleTakePhoto()}
            />
            {imagePreviewUri ? (
              <Button
                label="Retirer"
                icon="trash-outline"
                size="sm"
                variant="ghost"
                onPress={handleRemovePhoto}
              />
            ) : null}
          </View>
        </Card>
      </View>

      {/* Section 3 : Ingrédients */}
      <View className="mb-6">
        <SectionHeader
          title="Ingrédients nécessaires"
          subtitle="Précisez les quantités, unités normalisées et ingrédients facultatifs"
        />

        {typeof errors.ingredients?.message === 'string' ? (
          <Text className="mb-2 text-xs font-medium text-red-600 dark:text-red-400">
            {errors.ingredients.message}
          </Text>
        ) : null}

        <View className="gap-3">
          {ingredientsArray.fields.map((field, index) => {
            const currentItem = watchedIngredients[index];
            const itemErrors = errors.ingredients?.[index];

            return (
              <Card key={field.id}>
                <View className="mb-3 flex-row items-center justify-between">
                  <View className="flex-row items-center gap-2">
                    <Text className="text-sm font-bold text-ink dark:text-white">
                      {field.ingredientName}
                    </Text>
                    {currentItem?.isOptional ? (
                      <Badge label="Facultatif" tone="neutral" />
                    ) : (
                      <Badge label="Obligatoire" tone="ready" />
                    )}
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Retirer ${field.ingredientName}`}
                    hitSlop={8}
                    onPress={() => ingredientsArray.remove(index)}
                    className="p-1"
                  >
                    <Ionicons name="trash-outline" size={18} color={theme.danger} />
                  </Pressable>
                </View>

                <Controller
                  control={control}
                  name={`ingredients.${index}.quantityText`}
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextField
                      label="Quantité (laisser vide si au goût)"
                      placeholder="Ex. 250"
                      keyboardType="decimal-pad"
                      value={value}
                      onBlur={onBlur}
                      onChangeText={(txt) => {
                        onChange(txt);
                        if (txt.trim().length === 0) {
                          setValue(`ingredients.${index}.unit`, null);
                        }
                      }}
                      error={itemErrors?.quantityText?.message}
                    />
                  )}
                />

                <Text className="mb-1.5 text-xs font-semibold text-ink dark:text-gray-200">
                  Unité de mesure
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerClassName="gap-1.5 pb-2"
                >
                  <FilterChip
                    label="Sans unité"
                    selected={currentItem?.unit === null}
                    onPress={() =>
                      setValue(`ingredients.${index}.unit`, null, { shouldValidate: true })
                    }
                  />
                  {ALL_UNITS.map((unit) => (
                    <FilterChip
                      key={unit}
                      label={UNIT_LABELS[unit]}
                      selected={currentItem?.unit === unit}
                      onPress={() =>
                        setValue(`ingredients.${index}.unit`, unit, { shouldValidate: true })
                      }
                    />
                  ))}
                </ScrollView>
                {itemErrors?.unit?.message ? (
                  <Text className="mt-1 text-xs text-red-600 dark:text-red-400">
                    {itemErrors.unit.message}
                  </Text>
                ) : null}

                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel="Ingrédient facultatif"
                  accessibilityState={{ checked: Boolean(currentItem?.isOptional) }}
                  onPress={() =>
                    setValue(`ingredients.${index}.isOptional`, !currentItem?.isOptional)
                  }
                  className="mt-2 flex-row items-center gap-2 py-1"
                >
                  <Ionicons
                    name={currentItem?.isOptional ? 'checkbox' : 'square-outline'}
                    size={20}
                    color={currentItem?.isOptional ? theme.primary : theme.textSecondary}
                  />
                  <Text className="text-xs font-medium text-ink-muted dark:text-gray-300">
                    Cet ingrédient est facultatif pour réaliser la recette
                  </Text>
                </Pressable>
              </Card>
            );
          })}

          <Button
            label="Ajouter un ingrédient"
            icon="add-circle-outline"
            variant="secondary"
            fullWidth
            onPress={() => setIsIngredientModalOpen(true)}
          />
        </View>
      </View>

      {/* Section 4 : Étapes de préparation */}
      <View className="mb-8">
        <SectionHeader title="Étapes de préparation" subtitle="Décrivez pas à pas votre recette" />

        {typeof errors.steps?.message === 'string' ? (
          <Text className="mb-2 text-xs font-medium text-red-600 dark:text-red-400">
            {errors.steps.message}
          </Text>
        ) : typeof errors.steps?.root?.message === 'string' ? (
          <Text className="mb-2 text-xs font-medium text-red-600 dark:text-red-400">
            {errors.steps.root.message}
          </Text>
        ) : null}

        <View className="gap-3">
          {stepsArray.fields.map((stepField, index) => (
            <Card key={stepField.id}>
              <View className="mb-2 flex-row items-center justify-between">
                <Badge label={`Étape ${index + 1}`} tone="ready" />
                <View className="flex-row items-center gap-2">
                  {index > 0 ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Monter l'étape ${index + 1}`}
                      hitSlop={8}
                      onPress={() => stepsArray.move(index, index - 1)}
                      className="p-1"
                    >
                      <Ionicons name="arrow-up" size={18} color={theme.textSecondary} />
                    </Pressable>
                  ) : null}
                  {index < stepsArray.fields.length - 1 ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Descendre l'étape ${index + 1}`}
                      hitSlop={8}
                      onPress={() => stepsArray.move(index, index + 1)}
                      className="p-1"
                    >
                      <Ionicons name="arrow-down" size={18} color={theme.textSecondary} />
                    </Pressable>
                  ) : null}
                  {stepsArray.fields.length > 1 ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Supprimer l'étape ${index + 1}`}
                      hitSlop={8}
                      onPress={() => stepsArray.remove(index)}
                      className="p-1"
                    >
                      <Ionicons name="trash-outline" size={18} color={theme.danger} />
                    </Pressable>
                  ) : null}
                </View>
              </View>

              <Controller
                control={control}
                name={`steps.${index}.instruction`}
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextField
                    label={`Instruction de l'étape ${index + 1}`}
                    placeholder="Ex. Émincer l'oignon et le faire revenir dans l'huile d'olive..."
                    multiline
                    numberOfLines={3}
                    value={value}
                    onBlur={onBlur}
                    onChangeText={onChange}
                    error={errors.steps?.[index]?.instruction?.message}
                  />
                )}
              />
            </Card>
          ))}

          <Button
            label="Ajouter une étape"
            icon="add-outline"
            variant="outline"
            fullWidth
            onPress={() => stepsArray.append({ instruction: '' })}
          />
        </View>
      </View>

      {/* Actions d'enregistrement : Brouillon vs Publier */}
      <View className="gap-3">
        <Button
          label={
            initialRecipe && !initialRecipe.isDraft
              ? 'Enregistrer la recette'
              : 'Publier la recette'
          }
          icon="checkmark-circle-outline"
          variant="primary"
          size="lg"
          fullWidth
          isLoading={isSubmitting}
          onPress={() => triggerSave(false)}
        />
        <Button
          label="Enregistrer comme brouillon"
          icon="document-outline"
          variant="outline"
          fullWidth
          disabled={isSubmitting}
          onPress={() => triggerSave(true)}
        />
      </View>

      <IngredientAutocompleteModal
        visible={isIngredientModalOpen}
        excludedIngredientIds={watchedIngredients.map((i) => i.ingredientId)}
        onClose={() => setIsIngredientModalOpen(false)}
        onSelectIngredient={handleSelectIngredient}
      />
    </ScreenContainer>
  );
}

import { z } from 'zod';

import { INGREDIENT_CATEGORIES } from '@/domain/entities/ingredient';
import { DIFFICULTY_LEVELS } from '@/domain/entities/recipe';

import { measurementUnitSchema } from './unit.schema';

export const createPersonalIngredientSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Le nom de l'ingrédient doit contenir au moins 2 caractères.")
    .max(120, "Le nom de l'ingrédient ne peut pas dépasser 120 caractères."),
  category: z.enum(INGREDIENT_CATEGORIES),
  defaultUnit: measurementUnitSchema.nullable(),
});

export type CreatePersonalIngredientFormValues = z.infer<typeof createPersonalIngredientSchema>;

export const recipeIngredientInputSchema = z
  .object({
    ingredientId: z.string().min(1, 'Veuillez sélectionner un ingrédient.'),
    ingredientName: z.string().trim().min(1, "Nom d'ingrédient manquant."),
    quantityText: z.string().trim(),
    unit: measurementUnitSchema.nullable(),
    isOptional: z.boolean(),
  })
  .superRefine((val, ctx) => {
    const hasQty = val.quantityText.length > 0;
    const hasUnit = val.unit !== null;

    if (hasQty) {
      const normalizedNumber = Number(val.quantityText.replace(',', '.'));
      if (!Number.isFinite(normalizedNumber) || normalizedNumber <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['quantityText'],
          message: 'La quantité doit être un nombre strictement positif.',
        });
      }
      if (!hasUnit) {
        ctx.addIssue({
          code: 'custom',
          path: ['unit'],
          message: 'Choisissez une unité pour cette quantité.',
        });
      }
    } else if (hasUnit) {
      ctx.addIssue({
        code: 'custom',
        path: ['quantityText'],
        message: "Saisissez une quantité ou retirez l'unité.",
      });
    }
  });

export type RecipeIngredientFormItem = z.infer<typeof recipeIngredientInputSchema>;

export const recipeStepInputSchema = z.object({
  instruction: z.string().trim(),
});

function parseOptionalNonNegativeInt(
  raw: string,
  fieldLabel: string,
  ctx: z.RefinementCtx,
  path: (string | number)[],
): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < 0) {
    ctx.addIssue({
      code: 'custom',
      path,
      message: `${fieldLabel} doit être un nombre entier positif ou nul (en minutes).`,
    });
    return null;
  }
  return num;
}

function parseOptionalPositiveInt(
  raw: string,
  fieldLabel: string,
  ctx: z.RefinementCtx,
  path: (string | number)[],
): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num <= 0) {
    ctx.addIssue({
      code: 'custom',
      path,
      message: `${fieldLabel} doit être un entier supérieur ou égal à 1.`,
    });
    return null;
  }
  return num;
}

export const baseRecipeFormSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Le nom de la recette est obligatoire.')
      .max(160, 'Le nom ne peut pas dépasser 160 caractères.'),
    description: z
      .string()
      .trim()
      .max(1000, 'La description ne peut pas dépasser 1000 caractères.'),
    preparationTimeText: z.string(),
    cookingTimeText: z.string(),
    servingsText: z.string(),
    difficulty: z.enum(DIFFICULTY_LEVELS).nullable(),
    ingredients: z.array(recipeIngredientInputSchema),
    steps: z.array(recipeStepInputSchema),
    isDraft: z.boolean(),
  })
  .superRefine((values, ctx) => {
    parseOptionalNonNegativeInt(values.preparationTimeText, 'Le temps de préparation', ctx, [
      'preparationTimeText',
    ]);
    parseOptionalNonNegativeInt(values.cookingTimeText, 'Le temps de cuisson', ctx, [
      'cookingTimeText',
    ]);
    const servings = parseOptionalPositiveInt(values.servingsText, 'Le nombre de portions', ctx, [
      'servingsText',
    ]);

    // En mode publication (`isDraft === false`), tous les critères de complétude sont exigés
    if (!values.isDraft) {
      if (servings === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['servingsText'],
          message: 'Indiquez le nombre de portions pour publier la recette.',
        });
      }

      if (values.difficulty === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['difficulty'],
          message: 'Sélectionnez un niveau de difficulté pour publier la recette.',
        });
      }

      if (values.ingredients.length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['ingredients'],
          message: 'Ajoutez au moins un ingrédient pour publier la recette.',
        });
      }

      const nonEmptySteps = values.steps.filter((s) => s.instruction.trim().length > 0);
      if (nonEmptySteps.length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['steps'],
          message: 'Décrivez au moins une étape de préparation pour publier la recette.',
        });
      }
    }
  });

export type RecipeFormValues = z.infer<typeof baseRecipeFormSchema>;

export function parseFrenchDecimal(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed.replace(',', '.'));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

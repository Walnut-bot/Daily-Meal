import { z } from 'zod';

import { MEAL_TYPES } from '@/domain/entities/planning';
import { DIFFICULTY_LEVELS } from '@/domain/entities/recipe';

export const mealPlanEntryFormSchema = z.object({
  recipeId: z.string().min(1, 'Veuillez choisir une recette.'),
  mealDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide.'),
  mealType: z.enum(MEAL_TYPES),
  servingsText: z
    .string()
    .trim()
    .refine(
      (val) => {
        const num = Number(val);
        return Number.isInteger(num) && num >= 1 && num <= 50;
      },
      { message: 'Indiquez un nombre entier de portions entre 1 et 50.' },
    ),
});

export type MealPlanEntryFormValues = z.infer<typeof mealPlanEntryFormSchema>;

export const autoPlanFormSchema = z.object({
  defaultServingsText: z
    .string()
    .trim()
    .refine(
      (val) => {
        const num = Number(val);
        return Number.isInteger(num) && num >= 1 && num <= 50;
      },
      { message: 'Portions entre 1 et 50.' },
    ),
  maxTotalTimeMinutes: z.number().int().positive().nullable(),
  difficulty: z.enum(DIFFICULTY_LEVELS).nullable(),
  prioritizeExpiring: z.boolean(),
  onlyAvailableStock: z.boolean(),
  overwriteExisting: z.boolean(),
});

export type AutoPlanFormValues = z.infer<typeof autoPlanFormSchema>;

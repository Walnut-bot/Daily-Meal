import { z } from 'zod';

import { parseFlexibleExpirationDate } from '@/domain/services/pantry-service';
import { parseFrenchDecimal } from '@/lib/validation/recipe.schema';

import { measurementUnitSchema } from './unit.schema';

export const PANTRY_QUANTITY_STATES = ['known', 'unknown', 'depleted'] as const;
export type PantryQuantityStateOption = (typeof PANTRY_QUANTITY_STATES)[number];

export const pantryItemFormSchema = z
  .object({
    ingredientId: z.string().min(1, 'Veuillez choisir un ingrédient.'),
    ingredientName: z.string().trim().min(1, "Nom d'ingrédient requis."),
    quantityState: z.enum(PANTRY_QUANTITY_STATES),
    quantityText: z.string().trim(),
    unit: measurementUnitSchema.nullable(),
    expirationDateText: z.string().trim(),
  })
  .superRefine((values, ctx) => {
    if (values.quantityState === 'known') {
      const parsedQty = parseFrenchDecimal(values.quantityText);
      if (parsedQty === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['quantityText'],
          message:
            'Indiquez une quantité strictement supérieure à 0 (ou choisissez Quantité inconnue).',
        });
      }

      if (values.unit === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['unit'],
          message: 'Sélectionnez une unité de mesure.',
        });
      }
    }

    const parsedDate = parseFlexibleExpirationDate(values.expirationDateText);
    if (parsedDate === 'INVALID') {
      ctx.addIssue({
        code: 'custom',
        path: ['expirationDateText'],
        message: 'Date invalide. Utilisez le format JJ/MM/AAAA (ex. 15/01/2027).',
      });
    }
  });

export type PantryItemFormValues = z.infer<typeof pantryItemFormSchema>;

import { z } from 'zod';

import { measurementUnitSchema } from './unit.schema';

export const shoppingItemFormSchema = z
  .object({
    ingredientId: z.string().nullable(),
    label: z
      .string()
      .trim()
      .min(1, "Le nom de l'article est obligatoire.")
      .max(160, "Le nom de l'article ne peut pas dépasser 160 caractères."),
    quantityText: z.string().trim(),
    unit: measurementUnitSchema.nullable(),
  })
  .superRefine((values, ctx) => {
    const hasQty = values.quantityText.length > 0;
    const hasUnit = values.unit !== null;

    if (hasQty) {
      const parsed = Number(values.quantityText.replace(',', '.'));
      if (!Number.isFinite(parsed) || parsed <= 0) {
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
        message: "Saisissez une quantité ou laissez l'unité vide.",
      });
    }
  });

export type ShoppingItemFormValues = z.infer<typeof shoppingItemFormSchema>;

import { z } from 'zod';

import {
  MAX_SCAN_IMAGE_BYTES,
  MAX_SCAN_PHOTOS,
  SCAN_CONFIDENCE_LEVELS,
} from '@/domain/entities/stock-scan';

import { measurementUnitSchema } from './unit.schema';

export const detectedIngredientSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    quantity: z.number().finite().positive().nullable(),
    unit: measurementUnitSchema.nullable(),
    confidence: z.enum(SCAN_CONFIDENCE_LEVELS),
  })
  .transform((val) => {
    // Cohérence stricte : jamais de quantité sans unité ni d'unité sans quantité
    if (val.quantity === null || val.unit === null) {
      return { ...val, quantity: null, unit: null };
    }
    return val;
  });

export const scanQuotaSchema = z.object({
  usedToday: z.number().int().min(0),
  dailyLimit: z.number().int().positive(),
  remainingToday: z.number().int().min(0),
});

export const stockScanResponseSchema = z.object({
  isUsable: z.boolean(),
  ingredients: z.array(detectedIngredientSchema).max(60),
  warnings: z.array(z.string().max(300)).max(10).default([]),
  quota: scanQuotaSchema.optional(),
});

export type StockScanResponsePayload = z.infer<typeof stockScanResponseSchema>;

export const preparedScanImageSchema = z.object({
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  base64: z.string().min(16),
  estimatedBytes: z.number().int().positive().max(MAX_SCAN_IMAGE_BYTES),
});

export const stockScanRequestSchema = z.object({
  consentAccepted: z.literal(true),
  images: z.array(preparedScanImageSchema).min(1).max(MAX_SCAN_PHOTOS),
});

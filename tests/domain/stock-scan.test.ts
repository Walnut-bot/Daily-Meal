import { describe, expect, it } from 'vitest';

import type { Ingredient, IngredientAlias } from '@/domain/entities/ingredient';
import type { PantryItem } from '@/domain/entities/pantry-item';
import {
  buildConfirmedScanSavePlan,
  deduplicateDetectedCandidates,
  mapStockScanErrorToFrench,
  matchDetectedIngredientsToCatalog,
} from '@/domain/services/stock-scan-service';
import {
  stockScanRequestSchema,
  stockScanResponseSchema,
} from '@/lib/validation/stock-scan.schema';

const GLOBAL_TOMATO: Ingredient = {
  id: 'ing-tomato',
  userId: null,
  name: 'Tomate',
  normalizedName: 'tomate',
  category: 'produce',
  defaultUnit: 'piece',
  createdAt: '2026-12-28T10:00:00Z',
  updatedAt: '2026-12-28T10:00:00Z',
};

const GLOBAL_EGG: Ingredient = {
  id: 'ing-egg',
  userId: null,
  name: 'Œuf',
  normalizedName: 'oeuf',
  category: 'dairy_eggs',
  defaultUnit: 'piece',
  createdAt: '2026-12-28T10:00:00Z',
  updatedAt: '2026-12-28T10:00:00Z',
};

const GLOBAL_CORNED_BEEF: Ingredient = {
  id: 'ing-corned',
  userId: null,
  name: 'Corned-beef',
  normalizedName: 'corned beef',
  category: 'meat_fish',
  defaultUnit: 'g',
  createdAt: '2026-12-28T10:00:00Z',
  updatedAt: '2026-12-28T10:00:00Z',
};

const PERSONAL_SPICE: Ingredient = {
  id: 'ing-yassa',
  userId: 'u1',
  name: 'Épices Yassa maison',
  normalizedName: 'epice yassa maison',
  category: 'condiments_spices',
  defaultUnit: 'cac',
  createdAt: '2026-12-28T10:00:00Z',
  updatedAt: '2026-12-28T10:00:00Z',
};

const ALIASES: IngredientAlias[] = [
  {
    id: 'al-1',
    ingredientId: 'ing-corned',
    userId: null,
    aliasName: 'Bœuf en conserve',
    normalizedAlias: 'boeuf en conserve',
  },
];

const EXISTING_PANTRY: PantryItem[] = [
  {
    id: 'p-1',
    userId: 'u1',
    ingredientId: 'ing-egg',
    ingredientName: 'Œuf',
    ingredientCategory: 'dairy_eggs',
    quantity: { state: 'known', value: 2, unit: 'piece' },
    expirationDate: '2027-01-05',
    createdAt: '2026-12-28T10:00:00Z',
    updatedAt: '2026-12-28T10:00:00Z',
  },
];

describe('stock-scan Zod validation (valid, malformed, unusable, consent)', () => {
  it('accepts a valid structured AI response and drops orphan quantity without unit', () => {
    const parsed = stockScanResponseSchema.safeParse({
      isUsable: true,
      ingredients: [
        { name: 'tomate', quantity: null, unit: null, confidence: 'high' },
        { name: 'oeuf', quantity: 4, unit: 'piece', confidence: 'medium' },
        { name: 'riz', quantity: 500, unit: null, confidence: 'high' },
      ],
      warnings: ['Zone arrière sombre'],
      quota: { usedToday: 1, dailyLimit: 20, remainingToday: 19 },
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.ingredients[2]?.quantity).toBeNull();
      expect(parsed.data.ingredients[2]?.unit).toBeNull();
    }
  });

  it('rejects malformed AI responses (bad confidence, unknown unit, missing fields)', () => {
    expect(
      stockScanResponseSchema.safeParse({
        isUsable: true,
        ingredients: [{ name: 'tomate', quantity: 2, unit: 'barquette', confidence: 'high' }],
      }).success,
    ).toBe(false);

    expect(
      stockScanResponseSchema.safeParse({
        isUsable: true,
        ingredients: [{ name: 'tomate', quantity: null, unit: null, confidence: 'certain' }],
      }).success,
    ).toBe(false);

    expect(stockScanResponseSchema.safeParse({ ingredients: [] }).success).toBe(false);
  });

  it('accepts an unusable photo response with empty ingredients and warning', () => {
    const parsed = stockScanResponseSchema.safeParse({
      isUsable: false,
      ingredients: [],
      warnings: ['Photo trop floue ou sombre pour identifier des aliments.'],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.isUsable).toBe(false);
      expect(parsed.data.ingredients).toEqual([]);
    }
  });

  it('requires explicit user consent and bounds photo count and byte size on client requests', () => {
    const validImage = {
      mimeType: 'image/jpeg' as const,
      base64: 'A'.repeat(32),
      estimatedBytes: 1024,
    };

    expect(
      stockScanRequestSchema.safeParse({ consentAccepted: false, images: [validImage] }).success,
    ).toBe(false);

    expect(
      stockScanRequestSchema.safeParse({
        consentAccepted: true,
        images: [validImage, validImage, validImage, validImage],
      }).success,
    ).toBe(false);

    expect(
      stockScanRequestSchema.safeParse({
        consentAccepted: true,
        images: [{ ...validImage, estimatedBytes: 3 * 1024 * 1024 }],
      }).success,
    ).toBe(false);
  });
});

describe('stock-scan-service (deduplication, catalog matching, human confirmation)', () => {
  it('deduplicates ingredients spotted across multiple photos without inventing conflicting quantities', () => {
    const deduped = deduplicateDetectedCandidates([
      { name: 'Tomates', quantity: 3, unit: 'piece', confidence: 'medium' },
      { name: 'tomate', quantity: 5, unit: 'piece', confidence: 'high' },
      { name: 'Lait', quantity: null, unit: null, confidence: 'low' },
      { name: 'lait', quantity: 1, unit: 'L', confidence: 'high' },
    ]);

    const tomate = deduped.find((d) => d.name.toLowerCase().startsWith('tomat'));
    expect(tomate?.confidence).toBe('high');
    // Quantités contradictoires (3 vs 5) -> remise à null (ne jamais inventer)
    expect(tomate?.quantity).toBeNull();
    expect(tomate?.unit).toBeNull();

    const lait = deduped.find((d) => d.name.toLowerCase() === 'lait');
    expect(lait?.confidence).toBe('high');
    expect(lait?.quantity).toBe(1);
    expect(lait?.unit).toBe('L');
  });

  it('matches global, alias and personal ingredients; unchecks uncertain/unmatched items by default', () => {
    const matched = matchDetectedIngredientsToCatalog(
      [
        { name: 'Tomates', quantity: 3, unit: 'piece', confidence: 'high' },
        { name: 'oeufs', quantity: 4, unit: 'piece', confidence: 'medium' },
        { name: 'Bœuf en conserve', quantity: null, unit: null, confidence: 'high' },
        { name: 'Épices Yassa maison', quantity: null, unit: null, confidence: 'high' },
        { name: 'Pâte mystère', quantity: 200, unit: 'g', confidence: 'low' },
      ],
      [GLOBAL_TOMATO, GLOBAL_EGG, GLOBAL_CORNED_BEEF, PERSONAL_SPICE],
      ALIASES,
      EXISTING_PANTRY,
    );

    const tomato = matched.find((m) => m.matchedIngredient?.id === 'ing-tomato');
    expect(tomato?.selected).toBe(true);
    expect(tomato?.isUncertain).toBe(false);
    expect(tomato?.quantityState).toBe('known');
    expect(tomato?.quantityText).toBe('3');
    expect(tomato?.matchSource).toBe('catalog_exact');

    // Confiance medium -> décoché par défaut + quantité passée en `unknown` par prudence
    const eggs = matched.find((m) => m.matchedIngredient?.id === 'ing-egg');
    expect(eggs?.selected).toBe(false);
    expect(eggs?.isUncertain).toBe(true);
    expect(eggs?.quantityState).toBe('unknown');

    // Synonyme résolu vers Corned-beef
    const corned = matched.find((m) => m.matchedIngredient?.id === 'ing-corned');
    expect(corned?.matchSource).toBe('alias_exact');
    expect(corned?.selected).toBe(true);

    // Ingrédient personnel résolu
    const yassa = matched.find((m) => m.matchedIngredient?.id === 'ing-yassa');
    expect(yassa?.matchSource).toBe('personal_exact');
    expect(yassa?.selected).toBe(true);

    // Inconnu du catalogue -> décoché par défaut
    const unknownItem = matched.find((m) => m.matchedIngredient === null);
    expect(unknownItem?.matchSource).toBe('unmatched');
    expect(unknownItem?.selected).toBe(false);
    expect(unknownItem?.isUncertain).toBe(true);
  });

  it('persists only explicitly confirmed items, combines compatible stock and refuses incompatible merge', () => {
    const matched = matchDetectedIngredientsToCatalog(
      [
        { name: 'Tomate', quantity: 2, unit: 'piece', confidence: 'high' },
        { name: 'Œuf', quantity: 4, unit: 'piece', confidence: 'high' },
        { name: 'Sauce maison', quantity: null, unit: null, confidence: 'low' },
      ],
      [GLOBAL_TOMATO, GLOBAL_EGG],
      [],
      EXISTING_PANTRY,
    );

    // Confirmer Tomate + Œuf (cumul 2 + 4 = 6) et laisser "Sauce maison" décoché
    const planOk = buildConfirmedScanSavePlan(matched, EXISTING_PANTRY);
    expect(planOk.ok).toBe(true);
    if (planOk.ok) {
      expect(planOk.items).toHaveLength(2);
      const eggsSave = planOk.items.find((i) => i.existingIngredient?.id === 'ing-egg');
      expect(eggsSave?.quantity).toEqual({ state: 'known', value: 6, unit: 'piece' });
    }

    // Tenter de cumuler des œufs en `g` avec un stock existant en `piece` -> refus explicite
    const badEggs = matched.map((item) =>
      item.matchedIngredient?.id === 'ing-egg'
        ? {
            ...item,
            selected: true,
            quantityState: 'known' as const,
            quantityText: '200',
            unit: 'g' as const,
            mergeStrategy: 'combine' as const,
          }
        : item,
    );
    const planBad = buildConfirmedScanSavePlan(badEggs, EXISTING_PANTRY);
    expect(planBad.ok).toBe(false);
  });

  it('translates server/network/rate-limit/configuration scan errors cleanly in French', () => {
    expect(mapStockScanErrorToFrench('AI_NOT_CONFIGURED')).toMatch(/GEMINI_API_KEY/);
    expect(mapStockScanErrorToFrench('AI_QUOTA_EXHAUSTED')).toMatch(/crédits/);
    expect(mapStockScanErrorToFrench('AI_AUTH_ERROR')).toMatch(/invalide/);
    expect(mapStockScanErrorToFrench('RATE_LIMIT_EXCEEDED')).toMatch(/Limite temporaire/);
    expect(mapStockScanErrorToFrench('NETWORK_ERROR')).toMatch(/connexion Internet/);
    expect(mapStockScanErrorToFrench('MALFORMED_AI_RESPONSE')).toMatch(/format inattendu/);
    expect(mapStockScanErrorToFrench('IMAGE_TOO_LARGE')).toMatch(/taille maximale/);
  });
});

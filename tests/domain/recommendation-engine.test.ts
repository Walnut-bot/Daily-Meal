import { describe, expect, it } from 'vitest';

import type { PantryItem } from '@/domain/entities/pantry-item';
import type { Recipe } from '@/domain/entities/recipe';
import {
  evaluateRecipeAgainstPantry,
  recommendRecipes,
} from '@/domain/services/recommendation-engine';

const REF_DATE = '2026-12-28';

function makePantryItem(
  ingredientId: string,
  ingredientName: string,
  quantity: PantryItem['quantity'],
  expirationDate: string | null = null,
): PantryItem {
  return {
    id: `p-${ingredientId}`,
    userId: 'u1',
    ingredientId,
    ingredientName,
    ingredientCategory: 'grocery',
    quantity,
    expirationDate,
    createdAt: '2026-12-28T10:00:00Z',
    updatedAt: '2026-12-28T10:00:00Z',
  };
}

const OMELETTE_RECIPE: Recipe = {
  id: 'rec-omelette',
  userId: 'u1',
  title: 'Omelette aux fines herbes',
  description: null,
  preparationTimeMinutes: 5,
  cookingTimeMinutes: 5,
  servings: 2,
  difficulty: 'easy',
  instructions: [{ order: 1, instruction: 'Battre les œufs et cuire au beurre.' }],
  ingredients: [
    {
      id: 'ri-1',
      ingredientId: 'ing-egg',
      ingredientName: 'Œuf',
      quantity: 4,
      unit: 'piece',
      isOptional: false,
    },
    {
      id: 'ri-2',
      ingredientId: 'ing-butter',
      ingredientName: 'Beurre',
      quantity: 20,
      unit: 'g',
      isOptional: false,
    },
    {
      id: 'ri-3',
      ingredientId: 'ing-chives',
      ingredientName: 'Ciboulette',
      quantity: 5,
      unit: 'g',
      isOptional: true,
    },
  ],
  imageUrl: null,
  isDraft: false,
  createdAt: '2026-12-28T10:00:00Z',
  updatedAt: '2026-12-28T10:00:00Z',
  deletedAt: null,
};

const RICE_CHICKEN_RECIPE: Recipe = {
  id: 'rec-rice-chicken',
  userId: 'u1',
  title: 'Riz au poulet et petits pois',
  description: null,
  preparationTimeMinutes: 15,
  cookingTimeMinutes: 25,
  servings: 4,
  difficulty: 'medium',
  instructions: [{ order: 1, instruction: 'Cuire le riz, le poulet et les petits pois.' }],
  ingredients: [
    {
      id: 'ri-4',
      ingredientId: 'ing-rice',
      ingredientName: 'Riz',
      quantity: 300,
      unit: 'g',
      isOptional: false,
    },
    {
      id: 'ri-5',
      ingredientId: 'ing-chicken',
      ingredientName: 'Blanc de poulet',
      quantity: 400,
      unit: 'g',
      isOptional: false,
    },
    {
      id: 'ri-6',
      ingredientId: 'ing-peas',
      ingredientName: 'Petits pois',
      quantity: 200,
      unit: 'g',
      isOptional: false,
    },
  ],
  imageUrl: null,
  isDraft: false,
  createdAt: '2026-12-28T10:00:00Z',
  updatedAt: '2026-12-28T10:00:00Z',
  deletedAt: null,
};

const DRAFT_RECIPE: Recipe = {
  ...OMELETTE_RECIPE,
  id: 'rec-draft',
  title: 'Brouillon secret',
  isDraft: true,
};

describe('RecommendationEngine (Phase 7 deterministic algorithm)', () => {
  it('classifies as Category A (ready) when all mandatory ingredients are available, including via compatible unit conversion and with missing optional ingredient', () => {
    const stock: PantryItem[] = [
      makePantryItem('ing-egg', 'Œuf', { state: 'known', value: 6, unit: 'piece' }),
      // 0.25 kg = 250 g >= 20 g requis ! Ciboulette facultative absente.
      makePantryItem('ing-butter', 'Beurre', { state: 'known', value: 0.25, unit: 'kg' }),
    ];

    const [rec] = recommendRecipes([OMELETTE_RECIPE], stock, undefined, REF_DATE);
    expect(rec).toBeDefined();
    expect(rec?.category).toBe('ready');
    expect(rec?.matchScore).toBe(100);
    expect(rec?.missingMandatoryCount).toBe(0);

    const chivesEval = rec?.evaluations.find((e) => e.ingredientId === 'ing-chives');
    expect(chivesEval?.status).toBe('optional_missing');
  });

  it('strictly excludes draft recipes (isDraft = true) and soft-deleted recipes', () => {
    const deletedRecipe: Recipe = {
      ...OMELETTE_RECIPE,
      id: 'rec-deleted',
      deletedAt: '2026-12-28T12:00:00Z',
    };
    const stock: PantryItem[] = [
      makePantryItem('ing-egg', 'Œuf', { state: 'known', value: 12, unit: 'piece' }),
      makePantryItem('ing-butter', 'Beurre', { state: 'known', value: 250, unit: 'g' }),
    ];

    expect(evaluateRecipeAgainstPantry(DRAFT_RECIPE, stock)).toBeNull();
    expect(recommendRecipes([DRAFT_RECIPE, deletedRecipe], stock, undefined, REF_DATE)).toEqual([]);
  });

  it('NEVER treats an unknown quantity as sufficient for Category A (ready)', () => {
    const stock: PantryItem[] = [
      makePantryItem('ing-egg', 'Œuf', { state: 'known', value: 6, unit: 'piece' }),
      makePantryItem('ing-butter', 'Beurre', { state: 'unknown' }),
    ];

    const [rec] = recommendRecipes([OMELETTE_RECIPE], stock, undefined, REF_DATE);
    expect(rec?.category).toBe('almost_ready');
    expect(rec?.uncertainOrInsufficientMandatoryCount).toBe(1);
    expect(rec?.evaluations.find((e) => e.ingredientId === 'ing-butter')?.status).toBe(
      'unknown_quantity',
    );
  });

  it('NEVER treats an incompatible unit as sufficient for Category A (ready)', () => {
    const stock: PantryItem[] = [
      makePantryItem('ing-egg', 'Œuf', { state: 'known', value: 6, unit: 'piece' }),
      // Beurre stocké en `piece` alors que la recette demande `20 g` -> incompatible !
      makePantryItem('ing-butter', 'Beurre', { state: 'known', value: 1, unit: 'piece' }),
    ];

    const [rec] = recommendRecipes([OMELETTE_RECIPE], stock, undefined, REF_DATE);
    expect(rec?.category).toBe('almost_ready');
    expect(rec?.evaluations.find((e) => e.ingredientId === 'ing-butter')?.status).toBe(
      'incompatible_unit',
    );
  });

  it('detects insufficient quantity accurately and computes exact missing amount', () => {
    const stock: PantryItem[] = [
      makePantryItem('ing-egg', 'Œuf', { state: 'known', value: 2, unit: 'piece' }),
      makePantryItem('ing-butter', 'Beurre', { state: 'known', value: 50, unit: 'g' }),
    ];

    const [rec] = recommendRecipes([OMELETTE_RECIPE], stock, undefined, REF_DATE);
    expect(rec?.category).toBe('almost_ready');
    const eggEval = rec?.evaluations.find((e) => e.ingredientId === 'ing-egg');
    expect(eggEval?.status).toBe('insufficient');
    expect(eggEval?.availableQuantityInRequiredUnit).toBe(2);
    expect(eggEval?.missingQuantityInRequiredUnit).toBe(2);
  });

  it('treats depleted stock items as missing and distinguishes Category B (1 missing) vs Category C (several missing)', () => {
    const stockForCatB: PantryItem[] = [
      makePantryItem('ing-rice', 'Riz', { state: 'known', value: 1, unit: 'kg' }),
      makePantryItem('ing-chicken', 'Blanc de poulet', { state: 'known', value: 500, unit: 'g' }),
      // Petits pois marqué épuisé -> compte comme manquant (1 seul manquant sur 3 -> Catégorie B)
      makePantryItem('ing-peas', 'Petits pois', { state: 'depleted' }),
    ];

    const [catB] = recommendRecipes([RICE_CHICKEN_RECIPE], stockForCatB, undefined, REF_DATE);
    expect(catB?.category).toBe('almost_ready');
    expect(catB?.missingMandatoryCount).toBe(1);

    // 2 manquants sur 3 -> Catégorie C (needs_shopping)
    const stockForCatC: PantryItem[] = [
      makePantryItem('ing-rice', 'Riz', { state: 'known', value: 1, unit: 'kg' }),
    ];
    const [catC] = recommendRecipes([RICE_CHICKEN_RECIPE], stockForCatC, undefined, REF_DATE);
    expect(catC?.category).toBe('needs_shopping');
    expect(catC?.missingMandatoryCount).toBe(2);
  });

  it('handles empty stock and empty catalog cleanly', () => {
    expect(recommendRecipes([], [makePantryItem('ing-egg', 'Œuf', { state: 'unknown' })])).toEqual(
      [],
    );

    const emptyStockResults = recommendRecipes(
      [OMELETTE_RECIPE, RICE_CHICKEN_RECIPE],
      [],
      undefined,
      REF_DATE,
    );
    expect(emptyStockResults).toHaveLength(2);
    expect(emptyStockResults.every((r) => r.category === 'needs_shopping')).toBe(true);
    expect(emptyStockResults.every((r) => r.matchScore === 0)).toBe(true);
  });

  it('scales required quantities dynamically when servings filter is provided', () => {
    // 4 œufs et 50 g de beurre suffisent pour 2 portions (recette de base), mais PAS pour 4 portions (8 œufs requis)
    const stock: PantryItem[] = [
      makePantryItem('ing-egg', 'Œuf', { state: 'known', value: 4, unit: 'piece' }),
      makePantryItem('ing-butter', 'Beurre', { state: 'known', value: 50, unit: 'g' }),
    ];

    const [forTwo] = recommendRecipes([OMELETTE_RECIPE], stock, { servings: 2 }, REF_DATE);
    expect(forTwo?.category).toBe('ready');

    const [forFour] = recommendRecipes([OMELETTE_RECIPE], stock, { servings: 4 }, REF_DATE);
    expect(forFour?.category).toBe('almost_ready');
    expect(
      forFour?.evaluations.find((e) => e.ingredientId === 'ing-egg')?.missingQuantityInRequiredUnit,
    ).toBe(4);
  });

  it('prioritizes recipes saving expiring ingredients within the same category and supports time/difficulty/anti-waste filters', () => {
    const stock: PantryItem[] = [
      makePantryItem('ing-egg', 'Œuf', { state: 'known', value: 6, unit: 'piece' }),
      makePantryItem('ing-butter', 'Beurre', { state: 'known', value: 100, unit: 'g' }),
      makePantryItem('ing-rice', 'Riz', { state: 'known', value: 1, unit: 'kg' }),
      // Poulet expire demain (2026-12-29) !
      makePantryItem(
        'ing-chicken',
        'Blanc de poulet',
        { state: 'known', value: 500, unit: 'g' },
        '2026-12-29',
      ),
      makePantryItem('ing-peas', 'Petits pois', { state: 'known', value: 400, unit: 'g' }),
    ];

    // Les deux sont `ready`, mais RICE_CHICKEN_RECIPE utilise le poulet qui expire demain -> classé 1er !
    const ranked = recommendRecipes(
      [OMELETTE_RECIPE, RICE_CHICKEN_RECIPE],
      stock,
      undefined,
      REF_DATE,
    );
    expect(ranked.map((r) => r.recipeId)).toEqual(['rec-rice-chicken', 'rec-omelette']);

    // Filtre durée <= 15 min -> seule l'omelette (10 min) reste
    const quickOnly = recommendRecipes(
      [OMELETTE_RECIPE, RICE_CHICKEN_RECIPE],
      stock,
      { maxTotalTimeMinutes: 15 },
      REF_DATE,
    );
    expect(quickOnly.map((r) => r.recipeId)).toEqual(['rec-omelette']);

    // Filtre anti-gaspillage -> seul le riz au poulet reste
    const antiWasteOnly = recommendRecipes(
      [OMELETTE_RECIPE, RICE_CHICKEN_RECIPE],
      stock,
      { onlyUsingExpiringIngredients: true },
      REF_DATE,
    );
    expect(antiWasteOnly.map((r) => r.recipeId)).toEqual(['rec-rice-chicken']);
  });
});

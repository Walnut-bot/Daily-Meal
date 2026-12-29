import { describe, expect, it } from 'vitest';

import type { PantryItem } from '@/domain/entities/pantry-item';
import type { MealPlan, MealPlanEntry } from '@/domain/entities/planning';
import type { Recipe } from '@/domain/entities/recipe';
import {
  buildEntriesFromPreviousPlan,
  findPlanForWeek,
  generateAutoMealPlan,
  getReusablePlans,
} from '@/domain/services/planning-service';

const NOW = '2026-12-28T10:00:00.000Z';
const TODAY = '2026-12-28';

function makeRecipe(overrides: Partial<Recipe> & Pick<Recipe, 'id' | 'title'>): Recipe {
  return {
    userId: 'u1',
    description: null,
    preparationTimeMinutes: 10,
    cookingTimeMinutes: 15,
    servings: 2,
    difficulty: 'easy',
    instructions: [{ order: 1, instruction: 'Préparer et cuire.' }],
    ingredients: [],
    imageUrl: null,
    isDraft: false,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

function makePantry(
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
    ingredientCategory: 'other',
    quantity,
    expirationDate,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

describe('planning-service (Phase 9)', () => {
  it('exclut systématiquement les brouillons et les recettes supprimées', () => {
    const recipes: Recipe[] = [
      makeRecipe({
        id: 'draft-1',
        title: 'Brouillon',
        isDraft: true,
        ingredients: [
          {
            id: 'ri1',
            ingredientId: 'oeuf',
            ingredientName: 'Œuf',
            quantity: 2,
            unit: 'piece',
            isOptional: false,
          },
        ],
      }),
      makeRecipe({
        id: 'del-1',
        title: 'Supprimée',
        deletedAt: NOW,
      }),
      makeRecipe({
        id: 'pub-1',
        title: 'Omelette',
        ingredients: [
          {
            id: 'ri2',
            ingredientId: 'oeuf',
            ingredientName: 'Œuf',
            quantity: 2,
            unit: 'piece',
            isOptional: false,
          },
        ],
      }),
    ];

    const result = generateAutoMealPlan({
      recipes,
      pantryItems: [makePantry('oeuf', 'Œuf', { state: 'known', value: 12, unit: 'piece' })],
      targetDates: ['2026-12-28'],
      existingEntries: [],
      preferences: { defaultServings: 2, mealTypes: ['lunch'] },
      referenceIsoDate: TODAY,
    });

    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0]?.recipeId).toBe('pub-1');
    expect(result.isFullyFeasible).toBe(true);
  });

  it('consomme le stock virtuel entre les repas et refuse de prétendre tout réalisable si insuffisant', () => {
    const chickenRecipe = makeRecipe({
      id: 'r-chicken',
      title: 'Poulet grillé',
      ingredients: [
        {
          id: 'ri1',
          ingredientId: 'poulet',
          ingredientName: 'Poulet',
          quantity: 400,
          unit: 'g',
          isOptional: false,
        },
      ],
    });

    const result = generateAutoMealPlan({
      recipes: [chickenRecipe],
      // 0.5 kg = 500 g : couvre le 1er repas (400 g), il ne reste que 100 g pour le 2e !
      pantryItems: [makePantry('poulet', 'Poulet', { state: 'known', value: 0.5, unit: 'kg' })],
      targetDates: ['2026-12-28', '2026-12-29'],
      existingEntries: [],
      preferences: { defaultServings: 2, mealTypes: ['lunch'] },
      referenceIsoDate: TODAY,
    });

    expect(result.suggestions).toHaveLength(2);
    expect(result.suggestions[0]?.feasibility).toBe('ready');
    expect(result.suggestions[1]?.feasibility).toBe('almost_ready');
    expect(result.isFullyFeasible).toBe(false);
    expect(result.warningMessage).toContain('pas entièrement réalisable');
  });

  it('évite la répétition consécutive et valorise les ingrédients proches de péremption', () => {
    const expiringRecipe = makeRecipe({
      id: 'r-epinard',
      title: 'Poêlée épinards',
      ingredients: [
        {
          id: 'ri1',
          ingredientId: 'epinard',
          ingredientName: 'Épinard',
          quantity: 200,
          unit: 'g',
          isOptional: false,
        },
      ],
    });
    const pastaRecipe = makeRecipe({
      id: 'r-pates',
      title: 'Pâtes nature',
      ingredients: [
        {
          id: 'ri2',
          ingredientId: 'pates',
          ingredientName: 'Pâtes',
          quantity: 200,
          unit: 'g',
          isOptional: false,
        },
      ],
    });

    const result = generateAutoMealPlan({
      recipes: [pastaRecipe, expiringRecipe],
      pantryItems: [
        makePantry('epinard', 'Épinard', { state: 'known', value: 1, unit: 'kg' }, '2026-12-29'),
        makePantry('pates', 'Pâtes', { state: 'known', value: 2, unit: 'kg' }),
      ],
      targetDates: ['2026-12-28', '2026-12-29'],
      existingEntries: [],
      preferences: { defaultServings: 2, mealTypes: ['lunch', 'dinner'], prioritizeExpiring: true },
      referenceIsoDate: TODAY,
    });

    expect(result.suggestions).toHaveLength(4);
    expect(result.suggestions[0]?.recipeId).toBe('r-epinard');
    // Jamais la même recette deux fois d'affilée lorsqu'il y a 2 recettes
    for (let i = 1; i < result.suggestions.length; i += 1) {
      expect(result.suggestions[i]?.recipeId).not.toBe(result.suggestions[i - 1]?.recipeId);
    }
  });

  it('laisse les créneaux vides si onlyAvailableStock est actif et le stock est insuffisant ou inconnu', () => {
    const recipe = makeRecipe({
      id: 'r1',
      title: 'Riz cantonnais',
      ingredients: [
        {
          id: 'ri1',
          ingredientId: 'riz',
          ingredientName: 'Riz',
          quantity: 200,
          unit: 'g',
          isOptional: false,
        },
      ],
    });

    const result = generateAutoMealPlan({
      recipes: [recipe],
      // Quantité inconnue -> jamais considérée prête avec certitude
      pantryItems: [makePantry('riz', 'Riz', { state: 'unknown' })],
      targetDates: ['2026-12-28'],
      existingEntries: [],
      preferences: { defaultServings: 2, mealTypes: ['lunch'], onlyAvailableStock: true },
      referenceIsoDate: TODAY,
    });

    expect(result.suggestions).toHaveLength(0);
    expect(result.unfilledSlotCount).toBe(1);
    expect(result.isFullyFeasible).toBe(false);
    expect(result.warningMessage).toContain('laissé(s) vide(s)');
  });

  it('filtre par temps maximal et difficulté', () => {
    const fast = makeRecipe({
      id: 'fast',
      title: 'Salade rapide',
      preparationTimeMinutes: 10,
      cookingTimeMinutes: 0,
      difficulty: 'easy',
    });
    const slow = makeRecipe({
      id: 'slow',
      title: 'Ragoût long',
      preparationTimeMinutes: 30,
      cookingTimeMinutes: 90,
      difficulty: 'hard',
    });

    const result = generateAutoMealPlan({
      recipes: [fast, slow],
      pantryItems: [],
      targetDates: ['2026-12-28'],
      existingEntries: [],
      preferences: {
        defaultServings: 2,
        mealTypes: ['dinner'],
        maxTotalTimeMinutes: 20,
        difficulty: 'easy',
      },
      referenceIsoDate: TODAY,
    });

    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0]?.recipeId).toBe('fast');
  });

  it('réutilise un planning précédent en décalant les dates et en ignorant les recettes supprimées', () => {
    const sourceEntries: MealPlanEntry[] = [
      {
        id: 'e1',
        mealPlanId: 'mp-old',
        recipeId: 'r-ok',
        mealDate: '2026-12-21', // Lundi
        mealType: 'lunch',
        servings: 3,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'e2',
        mealPlanId: 'mp-old',
        recipeId: 'r-deleted',
        mealDate: '2026-12-23', // Mercredi
        mealType: 'dinner',
        servings: 2,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    let seq = 0;
    const { entries, skippedCount } = buildEntriesFromPreviousPlan({
      sourcePlanStartDate: '2026-12-21',
      sourceEntries,
      targetPlanId: 'mp-new',
      targetPlanStartDate: '2026-12-28',
      validPublishedRecipeIds: new Set(['r-ok']),
      idFactory: () => `new-${(seq += 1)}`,
      nowIso: NOW,
    });

    expect(skippedCount).toBe(1);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      id: 'new-1',
      mealPlanId: 'mp-new',
      recipeId: 'r-ok',
      mealDate: '2026-12-28',
      mealType: 'lunch',
      servings: 3,
    });

    const plans: MealPlan[] = [
      {
        id: 'mp-old',
        userId: 'u1',
        name: 'Semaine passée',
        startDate: '2026-12-21',
        endDate: '2026-12-27',
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'mp-new',
        userId: 'u1',
        name: 'Semaine actuelle',
        startDate: '2026-12-28',
        endDate: '2027-01-03',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    expect(findPlanForWeek(plans, '2026-12-28', '2027-01-03')?.id).toBe('mp-new');
    expect(getReusablePlans(plans, '2026-12-28').map((p) => p.id)).toEqual(['mp-old']);
  });
});

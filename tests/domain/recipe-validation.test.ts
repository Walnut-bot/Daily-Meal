import { describe, expect, it } from 'vitest';

import { parseRecipeStepsJson } from '@/lib/supabase/mappers';
import {
  baseRecipeFormSchema,
  createPersonalIngredientSchema,
  parseFrenchDecimal,
} from '@/lib/validation/recipe.schema';

describe('recipe & ingredient Zod schemas', () => {
  it('allows saving an incomplete recipe as draft (isDraft = true) with only a title', () => {
    const result = baseRecipeFormSchema.safeParse({
      title: 'Idée soupe d’hiver',
      description: '',
      preparationTimeText: '',
      cookingTimeText: '',
      servingsText: '',
      difficulty: null,
      ingredients: [],
      steps: [{ instruction: '' }],
      isDraft: true,
    });

    expect(result.success).toBe(true);
  });

  it('rejects publishing (isDraft = false) when servings, difficulty, ingredients or steps are missing', () => {
    const incompletePublished = baseRecipeFormSchema.safeParse({
      title: 'Omelette nature',
      description: '',
      preparationTimeText: '5',
      cookingTimeText: '5',
      servingsText: '',
      difficulty: null,
      ingredients: [],
      steps: [{ instruction: '   ' }],
      isDraft: false,
    });

    expect(incompletePublished.success).toBe(false);
    if (!incompletePublished.success) {
      const paths = incompletePublished.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('servingsText');
      expect(paths).toContain('difficulty');
      expect(paths).toContain('ingredients');
      expect(paths).toContain('steps');
    }
  });

  it('accepts a complete published recipe and enforces quantity/unit pairing', () => {
    const validPublished = baseRecipeFormSchema.safeParse({
      title: 'Omelette nature',
      description: 'Simple et rapide',
      preparationTimeText: '5',
      cookingTimeText: '5',
      servingsText: '2',
      difficulty: 'easy',
      ingredients: [
        {
          ingredientId: 'ing-1',
          ingredientName: 'Œuf',
          quantityText: '4',
          unit: 'piece',
          isOptional: false,
        },
        {
          ingredientId: 'ing-2',
          ingredientName: 'Ciboulette',
          quantityText: '',
          unit: null,
          isOptional: true,
        },
      ],
      steps: [{ instruction: 'Battre les œufs puis cuire à la poêle.' }],
      isDraft: false,
    });

    expect(validPublished.success).toBe(true);

    // Quantité fournie sans unité -> rejet
    const missingUnit = baseRecipeFormSchema.safeParse({
      title: 'Test',
      description: '',
      preparationTimeText: '',
      cookingTimeText: '',
      servingsText: '2',
      difficulty: 'easy',
      ingredients: [
        {
          ingredientId: 'ing-1',
          ingredientName: 'Farine',
          quantityText: '250',
          unit: null,
          isOptional: false,
        },
      ],
      steps: [{ instruction: 'Mélanger.' }],
      isDraft: false,
    });

    expect(missingUnit.success).toBe(false);
  });

  it('parses French comma decimals and JSONB steps cleanly', () => {
    expect(parseFrenchDecimal('2,5')).toBe(2.5);
    expect(parseFrenchDecimal('100')).toBe(100);
    expect(parseFrenchDecimal('')).toBeNull();

    expect(
      parseRecipeStepsJson([
        { order: 2, instruction: 'Cuire 10 min.' },
        { order: 1, instruction: 'Préparer la pâte.' },
      ]),
    ).toEqual([
      { order: 1, instruction: 'Préparer la pâte.' },
      { order: 2, instruction: 'Cuire 10 min.' },
    ]);

    expect(
      createPersonalIngredientSchema.safeParse({
        name: 'Garam masala',
        category: 'condiments_spices',
        defaultUnit: 'cac',
      }).success,
    ).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';

import type { Recipe } from '@/domain/entities/recipe';
import { extractDistinctRecipeIngredients, filterRecipes } from '@/domain/services/recipe-filter';

const SAMPLE_RECIPES: Recipe[] = [
  {
    id: 'r1',
    userId: 'u1',
    title: 'Œufs brouillés aux tomates',
    description: 'Petit plat express du soir',
    preparationTimeMinutes: 5,
    cookingTimeMinutes: 10,
    servings: 2,
    difficulty: 'easy',
    instructions: [{ order: 1, instruction: 'Battre et cuire à feu doux.' }],
    ingredients: [
      {
        id: 'ri1',
        ingredientId: 'ing-egg',
        ingredientName: 'Œuf',
        quantity: 4,
        unit: 'piece',
        isOptional: false,
      },
      {
        id: 'ri2',
        ingredientId: 'ing-tomato',
        ingredientName: 'Tomate',
        quantity: 2,
        unit: 'piece',
        isOptional: false,
      },
    ],
    imageUrl: null,
    isDraft: false,
    createdAt: '2026-12-28T10:00:00Z',
    updatedAt: '2026-12-28T10:00:00Z',
    deletedAt: null,
  },
  {
    id: 'r2',
    userId: 'u1',
    title: 'Bœuf bourguignon mijoté',
    description: 'Recette familiale longue cuisson',
    preparationTimeMinutes: 30,
    cookingTimeMinutes: 150,
    servings: 6,
    difficulty: 'hard',
    instructions: [{ order: 1, instruction: 'Mijoter longuement.' }],
    ingredients: [
      {
        id: 'ri3',
        ingredientId: 'ing-beef',
        ingredientName: 'Bœuf',
        quantity: 1,
        unit: 'kg',
        isOptional: false,
      },
    ],
    imageUrl: null,
    isDraft: false,
    createdAt: '2026-12-28T11:00:00Z',
    updatedAt: '2026-12-28T11:00:00Z',
    deletedAt: null,
  },
  {
    id: 'r3',
    userId: 'u1',
    title: 'Idée gâteau aux œufs',
    description: null,
    preparationTimeMinutes: null,
    cookingTimeMinutes: null,
    servings: null,
    difficulty: null,
    instructions: [],
    ingredients: [
      {
        id: 'ri4',
        ingredientId: 'ing-egg',
        ingredientName: 'Œuf',
        quantity: null,
        unit: null,
        isOptional: false,
      },
    ],
    imageUrl: null,
    isDraft: true,
    createdAt: '2026-12-28T12:00:00Z',
    updatedAt: '2026-12-28T12:00:00Z',
    deletedAt: null,
  },
];

describe('filterRecipes & extractDistinctRecipeIngredients', () => {
  it('filters published vs drafts, easy difficulty and quick <= 30 min recipes', () => {
    expect(filterRecipes(SAMPLE_RECIPES, { quickFilter: 'all' }).map((r) => r.id)).toEqual([
      'r1',
      'r2',
      'r3',
    ]);
    expect(filterRecipes(SAMPLE_RECIPES, { quickFilter: 'published' }).map((r) => r.id)).toEqual([
      'r1',
      'r2',
    ]);
    expect(filterRecipes(SAMPLE_RECIPES, { quickFilter: 'drafts' }).map((r) => r.id)).toEqual([
      'r3',
    ]);
    expect(filterRecipes(SAMPLE_RECIPES, { quickFilter: 'easy' }).map((r) => r.id)).toEqual(['r1']);
    expect(filterRecipes(SAMPLE_RECIPES, { quickFilter: 'quick' }).map((r) => r.id)).toEqual([
      'r1',
    ]);
  });

  it('searches accent-insensitively across title, description and ingredient names', () => {
    expect(filterRecipes(SAMPLE_RECIPES, { searchQuery: 'oeuf' }).map((r) => r.id)).toEqual([
      'r1',
      'r3',
    ]);
    expect(filterRecipes(SAMPLE_RECIPES, { searchQuery: 'boeuf' }).map((r) => r.id)).toEqual([
      'r2',
    ]);
    expect(filterRecipes(SAMPLE_RECIPES, { searchQuery: 'tomate' }).map((r) => r.id)).toEqual([
      'r1',
    ]);
    expect(filterRecipes(SAMPLE_RECIPES, { searchQuery: 'familiale' }).map((r) => r.id)).toEqual([
      'r2',
    ]);
  });

  it('filters accurately by selected ingredientId', () => {
    expect(filterRecipes(SAMPLE_RECIPES, { ingredientId: 'ing-egg' }).map((r) => r.id)).toEqual([
      'r1',
      'r3',
    ]);
    expect(
      filterRecipes(SAMPLE_RECIPES, {
        quickFilter: 'published',
        ingredientId: 'ing-egg',
      }).map((r) => r.id),
    ).toEqual(['r1']);
  });

  it('extracts distinct ingredients sorted by usage count then alphabetical name', () => {
    const facets = extractDistinctRecipeIngredients(SAMPLE_RECIPES);
    expect(facets).toEqual([
      { ingredientId: 'ing-egg', ingredientName: 'Œuf', recipeCount: 2 },
      { ingredientId: 'ing-beef', ingredientName: 'Bœuf', recipeCount: 1 },
      { ingredientId: 'ing-tomato', ingredientName: 'Tomate', recipeCount: 1 },
    ]);
  });
});

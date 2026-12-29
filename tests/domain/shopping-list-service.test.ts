import { describe, expect, it } from 'vitest';

import type { PantryItem } from '@/domain/entities/pantry-item';
import type { MealPlanEntry } from '@/domain/entities/planning';
import type { Recipe } from '@/domain/entities/recipe';
import type { ShoppingListItem } from '@/domain/entities/shopping';
import {
  buildPantryTransferPreviews,
  generateShoppingListFromPlan,
  groupShoppingItemsByCategory,
  mergeDraftsIntoShoppingList,
} from '@/domain/services/shopping-list-service';

const NOW = '2026-12-28T10:00:00.000Z';

function makeEntry(id: string, recipeId: string, servings: number): MealPlanEntry {
  return {
    id,
    mealPlanId: 'mp-1',
    recipeId,
    mealDate: '2026-12-28',
    mealType: 'dinner',
    servings,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function makeRecipe(
  id: string,
  title: string,
  servings: number,
  ingredients: Recipe['ingredients'],
): Recipe {
  return {
    id,
    userId: 'u1',
    title,
    description: null,
    preparationTimeMinutes: 10,
    cookingTimeMinutes: 20,
    servings,
    difficulty: 'easy',
    instructions: [{ order: 1, instruction: 'Cuisiner.' }],
    ingredients,
    imageUrl: null,
    isDraft: false,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
  };
}

function makePantry(
  ingredientId: string,
  ingredientName: string,
  category: PantryItem['ingredientCategory'],
  quantity: PantryItem['quantity'],
): PantryItem {
  return {
    id: `p-${ingredientId}`,
    userId: 'u1',
    ingredientId,
    ingredientName,
    ingredientCategory: category,
    quantity,
    expirationDate: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

describe('shopping-list-service (Phase 10)', () => {
  it('déduit le stock avec conversion compatible et met à l’échelle les portions', () => {
    const omelette = makeRecipe('r-omelette', 'Omelette', 2, [
      {
        id: '1',
        ingredientId: 'oeuf',
        ingredientName: 'Œuf',
        quantity: 4,
        unit: 'piece',
        isOptional: false,
      },
      {
        id: '2',
        ingredientId: 'huile',
        ingredientName: 'Huile',
        quantity: 2,
        unit: 'cas',
        isOptional: false,
      },
      {
        id: '3',
        ingredientId: 'persil',
        ingredientName: 'Persil',
        quantity: 10,
        unit: 'g',
        isOptional: true,
      },
    ]);
    const rizPoulet = makeRecipe('r-riz', 'Riz au poulet', 2, [
      {
        id: '4',
        ingredientId: 'riz',
        ingredientName: 'Riz',
        quantity: 300,
        unit: 'g',
        isOptional: false,
      },
      {
        id: '5',
        ingredientId: 'poulet',
        ingredientName: 'Poulet',
        quantity: 400,
        unit: 'g',
        isOptional: false,
      },
      {
        id: '6',
        ingredientId: 'huile',
        ingredientName: 'Huile',
        quantity: 1,
        unit: 'cas',
        isOptional: false,
      },
    ]);

    const result = generateShoppingListFromPlan({
      // Riz au poulet prévu pour 4 portions -> double 300 g -> 600 g riz et 800 g poulet
      entries: [makeEntry('e1', 'r-omelette', 2), makeEntry('e2', 'r-riz', 4)],
      recipes: [omelette, rizPoulet],
      pantryItems: [
        makePantry('oeuf', 'Œuf', 'dairy_eggs', { state: 'known', value: 6, unit: 'piece' }),
        makePantry('riz', 'Riz', 'grocery', { state: 'known', value: 1, unit: 'kg' }),
        makePantry('huile', 'Huile', 'condiments_spices', {
          state: 'known',
          value: 10,
          unit: 'cas',
        }),
        makePantry('poulet', 'Poulet', 'meat_fish', { state: 'known', value: 0.3, unit: 'kg' }),
      ],
    });

    expect(result.plannedMealCount).toBe(2);
    expect(result.coveredCount).toBe(3); // oeuf, huile, riz
    expect(result.itemsToVerify).toHaveLength(0);
    // Seul le poulet manque : 800 g requis - 300 g en stock = 500 g
    expect(result.itemsToBuy).toHaveLength(1);
    expect(result.itemsToBuy[0]).toMatchObject({
      ingredientId: 'poulet',
      quantity: 500,
      unit: 'g',
      reason: 'insufficient',
    });
  });

  it('fusionne les unités compatibles vers pivot (g/kg, ml/L) et sépare les unités incompatibles', () => {
    const r1 = makeRecipe('r1', 'Sauce', 2, [
      {
        id: '1',
        ingredientId: 'tomate',
        ingredientName: 'Tomate',
        quantity: 0.6,
        unit: 'kg',
        isOptional: false,
      },
      {
        id: '2',
        ingredientId: 'lait',
        ingredientName: 'Lait',
        quantity: 700,
        unit: 'ml',
        isOptional: false,
      },
    ]);
    const r2 = makeRecipe('r2', 'Salade', 2, [
      {
        id: '3',
        ingredientId: 'tomate',
        ingredientName: 'Tomate',
        quantity: 700,
        unit: 'g',
        isOptional: false,
      },
      {
        id: '4',
        ingredientId: 'tomate',
        ingredientName: 'Tomate',
        quantity: 3,
        unit: 'piece',
        isOptional: false,
      },
      {
        id: '5',
        ingredientId: 'lait',
        ingredientName: 'Lait',
        quantity: 50,
        unit: 'cl',
        isOptional: false,
      },
    ]);

    const result = generateShoppingListFromPlan({
      entries: [makeEntry('e1', 'r1', 2), makeEntry('e2', 'r2', 2)],
      recipes: [r1, r2],
      pantryItems: [],
    });

    // Tomate : 600 g + 700 g = 1.3 kg ET 3 piece séparément (pas de fusion trompeuse !)
    const tomatoLines = result.itemsToBuy.filter((i) => i.ingredientId === 'tomate');
    expect(tomatoLines).toHaveLength(2);
    expect(tomatoLines.find((l) => l.unit === 'kg')?.quantity).toBe(1.3);
    expect(tomatoLines.find((l) => l.unit === 'piece')?.quantity).toBe(3);

    // Lait : 700 ml + 50 cl (= 500 ml) = 1200 ml -> 1.2 L
    const milkLine = result.itemsToBuy.find((i) => i.ingredientId === 'lait');
    expect(milkLine?.quantity).toBe(1.2);
    expect(milkLine?.unit).toBe('L');
  });

  it('isole les quantités inconnues et unités incompatibles du stock dans itemsToVerify', () => {
    const r1 = makeRecipe('r1', 'Plat', 2, [
      {
        id: '1',
        ingredientId: 'riz',
        ingredientName: 'Riz',
        quantity: 200,
        unit: 'g',
        isOptional: false,
      },
      {
        id: '2',
        ingredientId: 'tomate',
        ingredientName: 'Tomate',
        quantity: 2,
        unit: 'piece',
        isOptional: false,
      },
    ]);

    const result = generateShoppingListFromPlan({
      entries: [makeEntry('e1', 'r1', 2)],
      recipes: [r1],
      pantryItems: [
        makePantry('riz', 'Riz', 'grocery', { state: 'unknown' }),
        makePantry('tomate', 'Tomate', 'produce', { state: 'known', value: 500, unit: 'g' }),
      ],
    });

    expect(result.coveredCount).toBe(0);
    expect(result.itemsToBuy).toHaveLength(0);
    expect(result.itemsToVerify).toHaveLength(2);
    expect(result.itemsToVerify.find((i) => i.ingredientId === 'riz')?.reason).toBe(
      'unknown_stock',
    );
    expect(result.itemsToVerify.find((i) => i.ingredientId === 'tomate')?.reason).toBe(
      'incompatible_unit',
    );
  });

  it('fusionne les brouillons compatibles dans la liste existante sans doublon et regroupe par rayon', () => {
    const existing: ShoppingListItem[] = [
      {
        id: 's1',
        userId: 'u1',
        ingredientId: 'tomate',
        customLabel: null,
        displayName: 'Tomate',
        category: 'produce',
        quantity: 400,
        unit: 'g',
        isPurchased: false,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 's2',
        userId: 'u1',
        ingredientId: 'savon',
        customLabel: 'Savon',
        displayName: 'Savon',
        category: 'other',
        quantity: null,
        unit: null,
        isPurchased: false,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    let seq = 0;
    const touched = mergeDraftsIntoShoppingList({
      existingItems: existing,
      drafts: [
        {
          ingredientId: 'tomate',
          displayName: 'Tomate',
          category: 'produce',
          quantity: 0.7,
          unit: 'kg',
          sourceRecipeTitles: ['Sauce'],
          note: null,
          reason: 'missing',
        },
        {
          ingredientId: 'tomate',
          displayName: 'Tomate',
          category: 'produce',
          quantity: 2,
          unit: 'piece',
          sourceRecipeTitles: ['Salade'],
          note: null,
          reason: 'missing',
        },
      ],
      userId: 'u1',
      idFactory: () => `gen-${(seq += 1)}`,
      nowIso: NOW,
    });

    // 1 ligne mise à jour (400 g + 0.7 kg = 1.1 kg) + 1 nouvelle ligne séparée (2 pièces)
    expect(touched).toHaveLength(2);
    expect(touched.find((t) => t.id === 's1')).toMatchObject({ quantity: 1.1, unit: 'kg' });
    expect(touched.find((t) => t.id === 'gen-1')).toMatchObject({ quantity: 2, unit: 'piece' });

    const sections = groupShoppingItemsByCategory([...existing, touched[1]!]);
    expect(sections.map((s) => s.category)).toEqual(['produce', 'other']);
  });

  it('prépare un aperçu sûr avant transfert vers Mon stock (refus de fusion incompatible)', () => {
    const purchased: ShoppingListItem[] = [
      {
        id: 's1',
        userId: 'u1',
        ingredientId: 'riz',
        customLabel: null,
        displayName: 'Riz',
        category: 'grocery',
        quantity: 1,
        unit: 'kg',
        isPurchased: true,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 's2',
        userId: 'u1',
        ingredientId: 'tomate',
        customLabel: null,
        displayName: 'Tomate',
        category: 'produce',
        quantity: 3,
        unit: 'piece',
        isPurchased: true,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 's3',
        userId: 'u1',
        ingredientId: null,
        customLabel: 'Éponge',
        displayName: 'Éponge',
        category: 'other',
        quantity: null,
        unit: null,
        isPurchased: true,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    const previews = buildPantryTransferPreviews(purchased, [
      makePantry('riz', 'Riz', 'grocery', { state: 'known', value: 500, unit: 'g' }),
      makePantry('tomate', 'Tomate', 'produce', { state: 'known', value: 400, unit: 'g' }),
    ]);

    expect(previews[0]?.status).toBe('combine_compatible');
    expect(previews[0]?.proposedQuantity).toEqual({ state: 'known', value: 1500, unit: 'g' });
    expect(previews[1]?.status).toBe('incompatible_units');
    expect(previews[2]?.status).toBe('skip_custom');
  });
});

import type { MeasurementUnit } from './unit';

export const INGREDIENT_CATEGORIES = [
  'produce',
  'meat_fish',
  'dairy_eggs',
  'grocery',
  'bakery',
  'frozen',
  'condiments_spices',
  'beverages',
  'other',
] as const;

export type IngredientCategory = (typeof INGREDIENT_CATEGORIES)[number];

export const INGREDIENT_CATEGORY_LABELS: Record<IngredientCategory, string> = {
  produce: 'Fruits & Légumes',
  meat_fish: 'Viandes & Poissons',
  dairy_eggs: 'Produits laitiers & Œufs',
  grocery: 'Épicerie salée & sucrée',
  bakery: 'Boulangerie',
  frozen: 'Surgelés',
  condiments_spices: 'Condiments & Épices',
  beverages: 'Boissons',
  other: 'Autres',
};

/**
 * Référentiel hybride :
 * - `userId === null` : ingrédient du catalogue global officiel (lecture seule).
 * - `userId !== null` : ingrédient personnel créé par cet utilisateur (isolé par RLS).
 */
export interface Ingredient {
  id: string;
  userId: string | null;
  name: string;
  normalizedName: string;
  category: IngredientCategory;
  defaultUnit: MeasurementUnit | null;
  createdAt: string;
  updatedAt: string;
}

export interface IngredientAlias {
  id: string;
  ingredientId: string;
  userId: string | null;
  aliasName: string;
  normalizedAlias: string;
}

import type { IngredientCategory } from './ingredient';
import type { MeasurementUnit } from './unit';

export type PantryQuantity =
  | { state: 'known'; value: number; unit: MeasurementUnit }
  | { state: 'unknown' }
  | { state: 'depleted' };

export interface PantryItem {
  id: string;
  userId: string;
  ingredientId: string;
  ingredientName: string;
  ingredientCategory: IngredientCategory;
  quantity: PantryQuantity;
  expirationDate: string | null;
  createdAt: string;
  updatedAt: string;
}

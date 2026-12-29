import type { IngredientCategory } from './ingredient';
import type { MeasurementUnit } from './unit';

export interface ShoppingListItem {
  id: string;
  userId: string;
  ingredientId: string | null;
  customLabel: string | null;
  displayName: string;
  category: IngredientCategory;
  quantity: number | null;
  unit: MeasurementUnit | null;
  isPurchased: boolean;
  createdAt: string;
  updatedAt: string;
}

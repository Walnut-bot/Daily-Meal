import type { PantryItem, PantryQuantity } from '../entities/pantry-item';

export interface UpsertPantryItemInput {
  userId: string;
  ingredientId: string;
  quantity: PantryQuantity;
  expirationDate: string | null;
}

export interface PantryRepository {
  listForUser(userId: string): Promise<PantryItem[]>;
  getByIngredientId(userId: string, ingredientId: string): Promise<PantryItem | null>;
  save(input: UpsertPantryItemInput): Promise<PantryItem>;
  delete(userId: string, itemId: string): Promise<void>;
}

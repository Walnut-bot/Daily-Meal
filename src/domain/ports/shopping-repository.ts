import type { ShoppingListItem } from '../entities/shopping';

export interface ShoppingRepository {
  listForUser(userId: string): Promise<ShoppingListItem[]>;
  saveMany(items: ShoppingListItem[]): Promise<ShoppingListItem[]>;
  togglePurchased(userId: string, itemId: string, isPurchased: boolean): Promise<void>;
  delete(userId: string, itemId: string): Promise<void>;
}

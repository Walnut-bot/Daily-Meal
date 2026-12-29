import type { SupabaseClient } from '@supabase/supabase-js';

import type { ShoppingListItem } from '@/domain/entities/shopping';
import type { ShoppingRepository } from '@/domain/ports/shopping-repository';

import { getSupabaseClient } from './client';
import type { Database } from './database.types';
import { buildRepositoryError } from './errors';
import { mapShoppingListItemRow, type ShoppingListItemJoinedRow } from './mappers';

const SHOPPING_SELECT_QUERY = `
  *,
  ingredients (
    id,
    name,
    category
  )
`;

export class SupabaseShoppingRepository implements ShoppingRepository {
  private readonly client: SupabaseClient<Database>;

  constructor(client?: SupabaseClient<Database>) {
    this.client = client ?? getSupabaseClient();
  }

  async listForUser(userId: string): Promise<ShoppingListItem[]> {
    const { data, error } = await this.client
      .from('shopping_list_items')
      .select(SHOPPING_SELECT_QUERY)
      .eq('user_id', userId)
      .order('is_purchased', { ascending: true })
      .order('created_at', { ascending: false });

    if (error) {
      throw buildRepositoryError('Impossible de charger votre liste de courses.', error);
    }

    const rows = (data ?? []) as unknown as ShoppingListItemJoinedRow[];
    return rows.map(mapShoppingListItemRow);
  }

  async saveMany(items: ShoppingListItem[]): Promise<ShoppingListItem[]> {
    if (items.length === 0) return [];

    const payloads: Database['public']['Tables']['shopping_list_items']['Insert'][] = items.map(
      (item) => ({
        id: item.id,
        user_id: item.userId,
        ingredient_id: item.ingredientId,
        custom_label: item.customLabel,
        quantity: item.quantity,
        unit: item.unit,
        is_purchased: item.isPurchased,
      }),
    );

    const { data, error } = await this.client
      .from('shopping_list_items')
      .upsert(payloads, { onConflict: 'id' })
      .select(SHOPPING_SELECT_QUERY);

    if (error) {
      throw buildRepositoryError("Impossible d'enregistrer les articles de courses.", error);
    }

    const rows = (data ?? []) as unknown as ShoppingListItemJoinedRow[];
    return rows.map(mapShoppingListItemRow);
  }

  async togglePurchased(userId: string, itemId: string, isPurchased: boolean): Promise<void> {
    const { error } = await this.client
      .from('shopping_list_items')
      .update({ is_purchased: isPurchased })
      .eq('id', itemId)
      .eq('user_id', userId);

    if (error) {
      throw buildRepositoryError("Impossible de mettre à jour l'état de cet article.", error);
    }
  }

  async delete(userId: string, itemId: string): Promise<void> {
    const { error } = await this.client
      .from('shopping_list_items')
      .delete()
      .eq('id', itemId)
      .eq('user_id', userId);

    if (error) {
      throw buildRepositoryError('Impossible de supprimer cet article de courses.', error);
    }
  }
}

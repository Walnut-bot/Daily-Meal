import type { SupabaseClient } from '@supabase/supabase-js';

import type { PantryItem } from '@/domain/entities/pantry-item';
import type { PantryRepository, UpsertPantryItemInput } from '@/domain/ports/pantry-repository';

import { getSupabaseClient } from './client';
import type { Database } from './database.types';
import { buildRepositoryError } from './errors';
import { mapPantryItemRow, type PantryItemJoinedRow } from './mappers';

const PANTRY_SELECT_QUERY = `
  *,
  ingredients (
    id,
    name,
    category
  )
`;

export class SupabasePantryRepository implements PantryRepository {
  private readonly client: SupabaseClient<Database>;

  constructor(client?: SupabaseClient<Database>) {
    this.client = client ?? getSupabaseClient();
  }

  async listForUser(userId: string): Promise<PantryItem[]> {
    const { data, error } = await this.client
      .from('pantry_items')
      .select(PANTRY_SELECT_QUERY)
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });

    if (error) {
      throw buildRepositoryError('Impossible de charger votre stock.', error);
    }

    const rows = (data ?? []) as unknown as PantryItemJoinedRow[];
    return rows.map(mapPantryItemRow);
  }

  async getByIngredientId(userId: string, ingredientId: string): Promise<PantryItem | null> {
    const { data, error } = await this.client
      .from('pantry_items')
      .select(PANTRY_SELECT_QUERY)
      .eq('user_id', userId)
      .eq('ingredient_id', ingredientId)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    return mapPantryItemRow(data as unknown as PantryItemJoinedRow);
  }

  async save(input: UpsertPantryItemInput): Promise<PantryItem> {
    const payload: Database['public']['Tables']['pantry_items']['Insert'] = {
      user_id: input.userId,
      ingredient_id: input.ingredientId,
      quantity_state: input.quantity.state,
      quantity: input.quantity.state === 'known' ? input.quantity.value : null,
      unit: input.quantity.state === 'known' ? input.quantity.unit : null,
      expiration_date: input.expirationDate,
    };

    const { data, error } = await this.client
      .from('pantry_items')
      .upsert(payload, { onConflict: 'user_id,ingredient_id' })
      .select(PANTRY_SELECT_QUERY)
      .single();

    if (error || !data) {
      throw buildRepositoryError(
        "Impossible d'enregistrer cet ingrédient dans votre stock.",
        error,
      );
    }

    return mapPantryItemRow(data as unknown as PantryItemJoinedRow);
  }

  async delete(userId: string, itemId: string): Promise<void> {
    const { error } = await this.client
      .from('pantry_items')
      .delete()
      .eq('id', itemId)
      .eq('user_id', userId);

    if (error) {
      throw buildRepositoryError('Impossible de retirer cet ingrédient de votre stock.', error);
    }
  }
}

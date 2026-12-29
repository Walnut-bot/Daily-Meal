import type { SupabaseClient } from '@supabase/supabase-js';

import type { Ingredient } from '@/domain/entities/ingredient';
import type {
  CreatePersonalIngredientInput,
  IngredientRepository,
} from '@/domain/ports/ingredient-repository';
import { normalizeIngredientName } from '@/domain/services/ingredient-normalizer';

import { getSupabaseClient } from './client';
import type { Database } from './database.types';
import { buildRepositoryError } from './errors';
import { mapIngredientRow } from './mappers';

export class SupabaseIngredientRepository implements IngredientRepository {
  private readonly client: SupabaseClient<Database>;

  constructor(client?: SupabaseClient<Database>) {
    this.client = client ?? getSupabaseClient();
  }

  async listAllVisible(): Promise<Ingredient[]> {
    const { data, error } = await this.client
      .from('ingredients')
      .select('*')
      .order('name', { ascending: true })
      .limit(1000);

    if (error) {
      throw buildRepositoryError('Impossible de synchroniser le catalogue des ingrédients.', error);
    }

    return (data ?? []).map(mapIngredientRow);
  }

  async searchForUser(_userId: string, query: string, limit = 20): Promise<Ingredient[]> {
    const normalizedQuery = normalizeIngredientName(query);

    if (!normalizedQuery) {
      const { data, error } = await this.client
        .from('ingredients')
        .select('*')
        .order('name', { ascending: true })
        .limit(limit);

      if (error) {
        throw buildRepositoryError('Impossible de charger le catalogue des ingrédients.', error);
      }

      return (data ?? []).map(mapIngredientRow);
    }

    const pattern = `%${normalizedQuery}%`;

    const [directRes, aliasRes] = await Promise.all([
      this.client.from('ingredients').select('*').ilike('normalized_name', pattern).limit(limit),
      this.client
        .from('ingredient_aliases')
        .select('ingredient_id, normalized_alias')
        .ilike('normalized_alias', pattern)
        .limit(limit),
    ]);

    if (directRes.error) {
      throw buildRepositoryError(
        'La recherche dans le référentiel des ingrédients a échoué.',
        directRes.error,
      );
    }

    const byId = new Map<string, Ingredient>();
    for (const row of directRes.data ?? []) {
      byId.set(row.id, mapIngredientRow(row));
    }

    const missingAliasIds = (aliasRes.data ?? [])
      .map((a) => a.ingredient_id)
      .filter((id) => !byId.has(id));

    if (missingAliasIds.length > 0) {
      const { data: aliasTargets } = await this.client
        .from('ingredients')
        .select('*')
        .in('id', missingAliasIds);

      for (const row of aliasTargets ?? []) {
        byId.set(row.id, mapIngredientRow(row));
      }
    }

    return Array.from(byId.values())
      .sort((a, b) => {
        const aExact = a.normalizedName === normalizedQuery ? 0 : 1;
        const bExact = b.normalizedName === normalizedQuery ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;

        const aPrefix = a.normalizedName.startsWith(normalizedQuery) ? 0 : 1;
        const bPrefix = b.normalizedName.startsWith(normalizedQuery) ? 0 : 1;
        if (aPrefix !== bPrefix) return aPrefix - bPrefix;

        return a.name.localeCompare(b.name, 'fr');
      })
      .slice(0, limit);
  }

  async findByNormalizedName(_userId: string, normalizedName: string): Promise<Ingredient | null> {
    const clean = normalizeIngredientName(normalizedName);
    if (!clean) return null;

    const { data: directRows, error } = await this.client
      .from('ingredients')
      .select('*')
      .eq('normalized_name', clean)
      .limit(2);

    if (error) {
      throw new Error('Erreur lors de la vérification du référentiel des ingrédients.');
    }

    if (directRows && directRows.length > 0) {
      // Privilégier l'ingrédient global s'il existe, sinon l'ingrédient personnel
      const globalMatch = directRows.find((r) => r.user_id === null) ?? directRows[0];
      if (globalMatch) {
        return mapIngredientRow(globalMatch);
      }
    }

    // Vérifier également les synonymes exacts
    const { data: aliasRows } = await this.client
      .from('ingredient_aliases')
      .select('ingredient_id')
      .eq('normalized_alias', clean)
      .limit(1);

    const aliasTargetId = aliasRows?.[0]?.ingredient_id;
    if (!aliasTargetId) {
      return null;
    }

    return this.getById(_userId, aliasTargetId);
  }

  async getById(_userId: string, ingredientId: string): Promise<Ingredient | null> {
    const { data, error } = await this.client
      .from('ingredients')
      .select('*')
      .eq('id', ingredientId)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    return mapIngredientRow(data);
  }

  async createPersonalIngredient(input: CreatePersonalIngredientInput): Promise<Ingredient> {
    const displayName = input.name.trim();
    const normalizedName = normalizeIngredientName(displayName);

    if (!normalizedName) {
      throw new Error("Le nom de l'ingrédient est invalide.");
    }

    // Éviter tout doublon avec le catalogue global, les synonymes ou les ingrédients déjà créés
    const existing = await this.findByNormalizedName(input.userId, normalizedName);
    if (existing) {
      return existing;
    }

    const { data, error } = await this.client
      .from('ingredients')
      .insert({
        user_id: input.userId,
        name: displayName,
        normalized_name: normalizedName,
        category: input.category,
        default_unit: input.defaultUnit,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw buildRepositoryError("Impossible d'enregistrer ce nouvel ingrédient personnel.", error);
    }

    return mapIngredientRow(data);
  }
}

import type { SupabaseClient } from '@supabase/supabase-js';

import type { MealPlan, MealPlanEntry } from '@/domain/entities/planning';
import type { PlanningRepository } from '@/domain/ports/planning-repository';

import { getSupabaseClient } from './client';
import type { Database } from './database.types';
import { buildRepositoryError } from './errors';
import { mapMealPlanEntryRow, mapMealPlanRow } from './mappers';

export class SupabasePlanningRepository implements PlanningRepository {
  private readonly client: SupabaseClient<Database>;

  constructor(client?: SupabaseClient<Database>) {
    this.client = client ?? getSupabaseClient();
  }

  async listPlansForUser(userId: string): Promise<MealPlan[]> {
    const { data, error } = await this.client
      .from('meal_plans')
      .select('*')
      .eq('user_id', userId)
      .order('start_date', { ascending: false });

    if (error) {
      throw buildRepositoryError('Impossible de charger vos plannings.', error);
    }

    return (data ?? []).map(mapMealPlanRow);
  }

  async listEntriesForDateRange(
    userId: string,
    startDate: string,
    endDate: string,
  ): Promise<MealPlanEntry[]> {
    const { data, error } = await this.client
      .from('meal_plan_entries')
      .select('*, meal_plans!inner(user_id)')
      .eq('meal_plans.user_id', userId)
      .gte('meal_date', startDate)
      .lte('meal_date', endDate)
      .order('meal_date', { ascending: true })
      .order('created_at', { ascending: true });

    if (error) {
      throw buildRepositoryError('Impossible de charger les repas planifiés.', error);
    }

    const rows = (data ??
      []) as unknown as Database['public']['Tables']['meal_plan_entries']['Row'][];
    return rows.map(mapMealPlanEntryRow);
  }

  async savePlan(plan: MealPlan): Promise<MealPlan> {
    const payload: Database['public']['Tables']['meal_plans']['Insert'] = {
      id: plan.id,
      user_id: plan.userId,
      name: plan.name,
      start_date: plan.startDate,
      end_date: plan.endDate,
    };

    const { data, error } = await this.client
      .from('meal_plans')
      .upsert(payload, { onConflict: 'id' })
      .select('*')
      .single();

    if (error || !data) {
      throw buildRepositoryError("Impossible d'enregistrer le planning.", error);
    }

    return mapMealPlanRow(data);
  }

  async saveEntry(entry: MealPlanEntry): Promise<MealPlanEntry> {
    const payload: Database['public']['Tables']['meal_plan_entries']['Insert'] = {
      id: entry.id,
      meal_plan_id: entry.mealPlanId,
      recipe_id: entry.recipeId,
      meal_date: entry.mealDate,
      meal_type: entry.mealType,
      servings: entry.servings,
    };

    const { data, error } = await this.client
      .from('meal_plan_entries')
      .upsert(payload, { onConflict: 'id' })
      .select('*')
      .single();

    if (error || !data) {
      throw buildRepositoryError("Impossible d'enregistrer ce repas dans le planning.", error);
    }

    return mapMealPlanEntryRow(data);
  }

  async deleteEntry(userId: string, entryId: string): Promise<void> {
    // Vérification explicite d'appartenance côté client en complément des politiques RLS
    const { data: existing, error: lookupError } = await this.client
      .from('meal_plan_entries')
      .select('id, meal_plans!inner(user_id)')
      .eq('id', entryId)
      .eq('meal_plans.user_id', userId)
      .maybeSingle();

    if (lookupError) {
      throw buildRepositoryError('Impossible de supprimer ce repas.', lookupError);
    }
    if (!existing) {
      return;
    }

    const { error } = await this.client.from('meal_plan_entries').delete().eq('id', entryId);

    if (error) {
      throw buildRepositoryError('Impossible de supprimer ce repas du planning.', error);
    }
  }
}

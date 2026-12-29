import type { MealPlan, MealPlanEntry } from '../entities/planning';

export interface PlanningRepository {
  listPlansForUser(userId: string): Promise<MealPlan[]>;
  listEntriesForDateRange(
    userId: string,
    startDate: string,
    endDate: string,
  ): Promise<MealPlanEntry[]>;
  savePlan(plan: MealPlan): Promise<MealPlan>;
  saveEntry(entry: MealPlanEntry): Promise<MealPlanEntry>;
  deleteEntry(userId: string, entryId: string): Promise<void>;
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { MealPlan, MealPlanEntry, MealType } from '@/domain/entities/planning';
import {
  buildEntriesFromPreviousPlan,
  findPlanForWeek,
  formatDefaultWeekPlanName,
} from '@/domain/services/planning-service';
import { useAuth } from '@/features/auth/auth-context';
import { OfflinePlanningRepository } from '@/lib/offline/offline-repositories';
import { generateClientUuid } from '@/lib/utils/uuid';

export function usePlanningRepository() {
  return useMemo(() => new OfflinePlanningRepository(), []);
}

export function useUserMealPlansQuery() {
  const { user } = useAuth();
  const repo = usePlanningRepository();

  return useQuery({
    queryKey: ['meal-plans', user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      if (!user) return [];
      return repo.listPlansForUser(user.id);
    },
  });
}

export function useWeekMealEntriesQuery(startDate: string, endDate: string) {
  const { user } = useAuth();
  const repo = usePlanningRepository();

  return useQuery({
    queryKey: ['meal-plan-entries', user?.id, startDate, endDate],
    enabled: Boolean(user?.id) && Boolean(startDate) && Boolean(endDate),
    queryFn: async () => {
      if (!user) return [];
      return repo.listEntriesForDateRange(user.id, startDate, endDate);
    },
  });
}

async function ensureWeekPlan(params: {
  repo: OfflinePlanningRepository;
  userId: string;
  existingPlans: readonly MealPlan[];
  startDate: string;
  endDate: string;
  weekRangeLabel: string;
}): Promise<MealPlan> {
  const existing = findPlanForWeek(params.existingPlans, params.startDate, params.endDate);
  if (existing) {
    return existing;
  }

  const nowIso = new Date().toISOString();
  return params.repo.savePlan({
    id: generateClientUuid(),
    userId: params.userId,
    name: formatDefaultWeekPlanName(params.weekRangeLabel),
    startDate: params.startDate,
    endDate: params.endDate,
    createdAt: nowIso,
    updatedAt: nowIso,
  });
}

export interface SaveSingleEntryParams {
  existingEntryId?: string | undefined;
  weekPlans: readonly MealPlan[];
  startDate: string;
  endDate: string;
  weekRangeLabel: string;
  mealDate: string;
  mealType: MealType;
  recipeId: string;
  servings: number;
}

export function useSaveMealPlanEntryMutation() {
  const { user } = useAuth();
  const repo = usePlanningRepository();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: SaveSingleEntryParams) => {
      if (!user) {
        throw new Error('Session expirée. Veuillez vous reconnecter.');
      }

      const plan = await ensureWeekPlan({
        repo,
        userId: user.id,
        existingPlans: params.weekPlans,
        startDate: params.startDate,
        endDate: params.endDate,
        weekRangeLabel: params.weekRangeLabel,
      });

      const nowIso = new Date().toISOString();
      const entry: MealPlanEntry = {
        id: params.existingEntryId ?? generateClientUuid(),
        mealPlanId: plan.id,
        recipeId: params.recipeId,
        mealDate: params.mealDate,
        mealType: params.mealType,
        servings: params.servings,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      return repo.saveEntry(entry);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['meal-plans', user?.id] }),
        queryClient.invalidateQueries({ queryKey: ['meal-plan-entries', user?.id] }),
      ]);
    },
  });
}

export interface ApplyAutoPlanBatchParams {
  weekPlans: readonly MealPlan[];
  startDate: string;
  endDate: string;
  weekRangeLabel: string;
  entriesToDeleteIds: readonly string[];
  newMeals: readonly {
    mealDate: string;
    mealType: MealType;
    recipeId: string;
    servings: number;
  }[];
}

export function useApplyMealPlanBatchMutation() {
  const { user } = useAuth();
  const repo = usePlanningRepository();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: ApplyAutoPlanBatchParams) => {
      if (!user) {
        throw new Error('Session expirée. Veuillez vous reconnecter.');
      }

      const plan = await ensureWeekPlan({
        repo,
        userId: user.id,
        existingPlans: params.weekPlans,
        startDate: params.startDate,
        endDate: params.endDate,
        weekRangeLabel: params.weekRangeLabel,
      });

      for (const entryId of params.entriesToDeleteIds) {
        await repo.deleteEntry(user.id, entryId);
      }

      const nowIso = new Date().toISOString();
      const saved: MealPlanEntry[] = [];
      for (const meal of params.newMeals) {
        const created = await repo.saveEntry({
          id: generateClientUuid(),
          mealPlanId: plan.id,
          recipeId: meal.recipeId,
          mealDate: meal.mealDate,
          mealType: meal.mealType,
          servings: meal.servings,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
        saved.push(created);
      }

      return saved;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['meal-plans', user?.id] }),
        queryClient.invalidateQueries({ queryKey: ['meal-plan-entries', user?.id] }),
      ]);
    },
  });
}

export interface ReusePreviousPlanParams {
  sourcePlan: MealPlan;
  targetWeekPlans: readonly MealPlan[];
  targetStartDate: string;
  targetEndDate: string;
  targetWeekRangeLabel: string;
  existingTargetEntryIds: readonly string[];
  replaceExisting: boolean;
  validPublishedRecipeIds: ReadonlySet<string>;
}

export function useReusePreviousPlanMutation() {
  const { user } = useAuth();
  const repo = usePlanningRepository();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: ReusePreviousPlanParams) => {
      if (!user) {
        throw new Error('Session expirée. Veuillez vous reconnecter.');
      }

      const sourceEntries = await repo.listEntriesForDateRange(
        user.id,
        params.sourcePlan.startDate,
        params.sourcePlan.endDate,
      );

      if (sourceEntries.length === 0) {
        return { copiedCount: 0, skippedCount: 0 };
      }

      const targetPlan = await ensureWeekPlan({
        repo,
        userId: user.id,
        existingPlans: params.targetWeekPlans,
        startDate: params.targetStartDate,
        endDate: params.targetEndDate,
        weekRangeLabel: params.targetWeekRangeLabel,
      });

      const { entries, skippedCount } = buildEntriesFromPreviousPlan({
        sourcePlanStartDate: params.sourcePlan.startDate,
        sourceEntries,
        targetPlanId: targetPlan.id,
        targetPlanStartDate: params.targetStartDate,
        validPublishedRecipeIds: params.validPublishedRecipeIds,
        idFactory: generateClientUuid,
        nowIso: new Date().toISOString(),
      });

      if (params.replaceExisting) {
        for (const entryId of params.existingTargetEntryIds) {
          await repo.deleteEntry(user.id, entryId);
        }
      }

      for (const entry of entries) {
        await repo.saveEntry(entry);
      }

      return { copiedCount: entries.length, skippedCount };
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['meal-plans', user?.id] }),
        queryClient.invalidateQueries({ queryKey: ['meal-plan-entries', user?.id] }),
      ]);
    },
  });
}

export function useDeleteMealPlanEntryMutation() {
  const { user } = useAuth();
  const repo = usePlanningRepository();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (entryId: string) => {
      if (!user) {
        throw new Error('Session expirée. Veuillez vous reconnecter.');
      }
      await repo.deleteEntry(user.id, entryId);
      return entryId;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['meal-plan-entries', user?.id] });
    },
  });
}

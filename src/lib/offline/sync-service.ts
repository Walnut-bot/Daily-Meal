import type { MealPlan, MealPlanEntry } from '@/domain/entities/planning';
import type { ShoppingListItem } from '@/domain/entities/shopping';
import type { SyncEntityType, SyncOutboxEntry } from '@/domain/entities/sync';
import type { CreatePersonalIngredientInput } from '@/domain/ports/ingredient-repository';
import type { UpsertPantryItemInput } from '@/domain/ports/pantry-repository';
import type { UpsertRecipeInput } from '@/domain/ports/recipe-repository';
import { addDaysToIsoDate } from '@/domain/services/pantry-service';
import {
  detectTimestampConflict,
  isLikelyNetworkError,
  processSyncOutboxBatch,
  type PushOutcome,
  type SyncBatchSummary,
} from '@/domain/services/sync-engine';
import { getLocalDatabase, getSyncMeta, setSyncMeta } from '@/lib/sqlite/database';
import {
  SqliteIngredientRepository,
  SqlitePantryRepository,
  SqlitePlanningRepository,
  SqliteRecipeRepository,
  SqliteShoppingRepository,
} from '@/lib/sqlite/sqlite-repositories';
import { SqliteSyncQueue } from '@/lib/sqlite/sqlite-sync-queue';
import { getSupabaseClient } from '@/lib/supabase/client';
import { mapMealPlanEntryRow } from '@/lib/supabase/mappers';
import { SupabaseIngredientRepository } from '@/lib/supabase/supabase-ingredient-repository';
import { SupabasePantryRepository } from '@/lib/supabase/supabase-pantry-repository';
import { SupabasePlanningRepository } from '@/lib/supabase/supabase-planning-repository';
import { SupabaseRecipeRepository } from '@/lib/supabase/supabase-recipe-repository';
import { SupabaseShoppingRepository } from '@/lib/supabase/supabase-shopping-repository';
import { useSyncStore } from '@/store/sync-store';

let activeSyncPromise: Promise<SyncBatchSummary | null> | null = null;

async function fetchRemoteUpdatedAt(
  entityType: SyncEntityType,
  entityId: string,
  userId: string,
): Promise<{ exists: boolean; updatedAt: string | null }> {
  const client = getSupabaseClient();

  if (entityType === 'recipe') {
    const { data, error } = await client
      .from('recipes')
      .select('updated_at')
      .eq('id', entityId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { exists: Boolean(data), updatedAt: data?.updated_at ?? null };
  }

  if (entityType === 'pantry_item') {
    const { data, error } = await client
      .from('pantry_items')
      .select('updated_at')
      .eq('id', entityId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { exists: Boolean(data), updatedAt: data?.updated_at ?? null };
  }

  if (entityType === 'meal_plan') {
    const { data, error } = await client
      .from('meal_plans')
      .select('updated_at')
      .eq('id', entityId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { exists: Boolean(data), updatedAt: data?.updated_at ?? null };
  }

  if (entityType === 'meal_plan_entry') {
    const { data, error } = await client
      .from('meal_plan_entries')
      .select('updated_at, meal_plans!inner(user_id)')
      .eq('id', entityId)
      .eq('meal_plans.user_id', userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { exists: Boolean(data), updatedAt: data?.updated_at ?? null };
  }

  if (entityType === 'shopping_list_item') {
    const { data, error } = await client
      .from('shopping_list_items')
      .select('updated_at')
      .eq('id', entityId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { exists: Boolean(data), updatedAt: data?.updated_at ?? null };
  }

  return { exists: false, updatedAt: null };
}

async function pushOutboxEntryToSupabase(
  userId: string,
  entry: SyncOutboxEntry,
  options?: { forceOverwrite?: boolean },
): Promise<PushOutcome> {
  const forceOverwrite = options?.forceOverwrite ?? false;

  // Vérification de conflit sur update/delete avant tout écrasement
  if (!forceOverwrite && (entry.operation === 'update' || entry.operation === 'delete')) {
    const remoteState = await fetchRemoteUpdatedAt(entry.entityType, entry.entityId, userId);
    if (remoteState.exists && detectTimestampConflict(entry.baseUpdatedAt, remoteState.updatedAt)) {
      return {
        status: 'conflict',
        reason:
          'Cet élément a été modifié sur un autre appareil ou sur le serveur depuis votre dernière synchronisation.',
      };
    }
  }

  const parsedPayload = JSON.parse(entry.payloadJson) as unknown;

  if (entry.entityType === 'ingredient') {
    const repo = new SupabaseIngredientRepository();
    if (entry.operation === 'create') {
      await repo.createPersonalIngredient(parsedPayload as CreatePersonalIngredientInput);
    }
    return { status: 'synced', remoteUpdatedAt: new Date().toISOString() };
  }

  if (entry.entityType === 'recipe') {
    const repo = new SupabaseRecipeRepository();
    if (entry.operation === 'delete') {
      await repo.delete(userId, entry.entityId);
      return { status: 'synced', remoteUpdatedAt: null };
    }
    const saved = await repo.save(parsedPayload as UpsertRecipeInput);
    return { status: 'synced', remoteUpdatedAt: saved.updatedAt };
  }

  if (entry.entityType === 'pantry_item') {
    const repo = new SupabasePantryRepository();
    if (entry.operation === 'delete') {
      await repo.delete(userId, entry.entityId);
      return { status: 'synced', remoteUpdatedAt: null };
    }
    const saved = await repo.save(parsedPayload as UpsertPantryItemInput);
    return { status: 'synced', remoteUpdatedAt: saved.updatedAt };
  }

  if (entry.entityType === 'meal_plan') {
    const repo = new SupabasePlanningRepository();
    const saved = await repo.savePlan(parsedPayload as MealPlan);
    return { status: 'synced', remoteUpdatedAt: saved.updatedAt };
  }

  if (entry.entityType === 'meal_plan_entry') {
    const repo = new SupabasePlanningRepository();
    if (entry.operation === 'delete') {
      await repo.deleteEntry(userId, entry.entityId);
      return { status: 'synced', remoteUpdatedAt: null };
    }
    const saved = await repo.saveEntry(parsedPayload as MealPlanEntry);
    return { status: 'synced', remoteUpdatedAt: saved.updatedAt };
  }

  if (entry.entityType === 'shopping_list_item') {
    const repo = new SupabaseShoppingRepository();
    if (entry.operation === 'delete') {
      await repo.delete(userId, entry.entityId);
      return { status: 'synced', remoteUpdatedAt: null };
    }
    const savedList = await repo.saveMany([parsedPayload as ShoppingListItem]);
    return { status: 'synced', remoteUpdatedAt: savedList[0]?.updatedAt ?? null };
  }

  return { status: 'failed', errorMessage: 'Type de synchronisation non pris en charge.' };
}

export async function refreshSyncStoreSnapshot(userId: string): Promise<void> {
  const db = await getLocalDatabase();
  if (!db) return;

  const queue = new SqliteSyncQueue(db, userId);
  const [pending, failed, conflicts, lastSyncedAt] = await Promise.all([
    queue.listPending(),
    queue.listFailed(),
    queue.listConflicts(),
    getSyncMeta(db, `last_synced_at:${userId}`),
  ]);

  useSyncStore.getState().setSnapshot({
    isOffline: useSyncStore.getState().isOffline,
    lastSyncedAt,
    pendingCount: pending.length,
    failedEntries: failed,
    conflictEntries: conflicts,
    lastError: useSyncStore.getState().lastError,
  });
}

/**
 * Synchronise la file `sync_outbox` avec Supabase puis rafraîchit les caches SQLite locaux
 * sans jamais écraser les entités locales encore en attente ou en conflit.
 */
export async function syncWithRemote(userId: string): Promise<SyncBatchSummary | null> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = (async () => {
    const db = await getLocalDatabase();
    if (!db) return null;

    useSyncStore.getState().setSyncing(true);
    const queue = new SqliteSyncQueue(db, userId);

    try {
      const batch = await processSyncOutboxBatch(queue, {
        pushEntry: (entry) => pushOutboxEntryToSupabase(userId, entry),
      });

      if (!batch.stoppedOffline) {
        // Rafraîchissement des caches locaux (en protégeant les entités encore en attente/conflit)
        const ingRemote = new SupabaseIngredientRepository();
        const recRemote = new SupabaseRecipeRepository();
        const panRemote = new SupabasePantryRepository();
        const planRemote = new SupabasePlanningRepository();
        const shopRemote = new SupabaseShoppingRepository();

        const today = new Date();
        const rangeStart = addDaysToIsoDate(today, -7);
        const rangeEnd = addDaysToIsoDate(today, 21);

        const [
          ingredients,
          recipes,
          pantryItems,
          plans,
          planEntries,
          shoppingItems,
          dirtyRecipes,
          dirtyPantry,
          dirtyPlans,
          dirtyPlanEntries,
          dirtyShopping,
        ] = await Promise.all([
          ingRemote.listAllVisible(),
          recRemote.listForUser(userId, { includeDrafts: true }),
          panRemote.listForUser(userId),
          planRemote.listPlansForUser(userId),
          planRemote.listEntriesForDateRange(userId, rangeStart, rangeEnd),
          shopRemote.listForUser(userId),
          queue.getDirtyEntityIds('recipe'),
          queue.getDirtyEntityIds('pantry_item'),
          queue.getDirtyEntityIds('meal_plan'),
          queue.getDirtyEntityIds('meal_plan_entry'),
          queue.getDirtyEntityIds('shopping_list_item'),
        ]);

        await new SqliteIngredientRepository(db).upsertMany(ingredients);
        await new SqliteRecipeRepository(db).replaceAllForUser(userId, recipes, dirtyRecipes);
        await new SqlitePantryRepository(db).replaceAllForUser(userId, pantryItems, dirtyPantry);
        const sqlitePlanning = new SqlitePlanningRepository(db, userId);
        await sqlitePlanning.replacePlansForUser(userId, plans, dirtyPlans);
        await sqlitePlanning.replaceEntriesForDateRange(
          userId,
          rangeStart,
          rangeEnd,
          planEntries,
          dirtyPlanEntries,
        );
        await new SqliteShoppingRepository(db).replaceAllForUser(
          userId,
          shoppingItems,
          dirtyShopping,
        );

        const nowIso = new Date().toISOString();
        await setSyncMeta(db, `last_synced_at:${userId}`, nowIso);
      }

      const [pending, failed, conflicts, lastSyncedAt] = await Promise.all([
        queue.listPending(),
        queue.listFailed(),
        queue.listConflicts(),
        getSyncMeta(db, `last_synced_at:${userId}`),
      ]);

      useSyncStore.getState().setSnapshot({
        isOffline: batch.stoppedOffline,
        lastSyncedAt,
        pendingCount: pending.length,
        failedEntries: failed,
        conflictEntries: conflicts,
        lastError: batch.stoppedOffline
          ? 'Hors ligne : vos modifications seront envoyées dès le retour du réseau.'
          : null,
      });

      return batch;
    } catch (err) {
      const offline = isLikelyNetworkError(err);
      const [pending, failed, conflicts, lastSyncedAt] = await Promise.all([
        queue.listPending(),
        queue.listFailed(),
        queue.listConflicts(),
        getSyncMeta(db, `last_synced_at:${userId}`),
      ]);

      useSyncStore.getState().setSnapshot({
        isOffline: offline,
        lastSyncedAt,
        pendingCount: pending.length,
        failedEntries: failed,
        conflictEntries: conflicts,
        lastError: offline
          ? 'Impossible de joindre Supabase : mode hors ligne actif.'
          : err instanceof Error
            ? err.message
            : 'Erreur lors de la synchronisation.',
      });
      return null;
    } finally {
      useSyncStore.getState().setSyncing(false);
      activeSyncPromise = null;
    }
  })();

  return activeSyncPromise;
}

/**
 * Résout explicitement un conflit détecté dans `sync_outbox` sur décision de l'utilisateur.
 */
export async function resolveOutboxConflict(
  userId: string,
  entryId: string,
  resolution: 'keep_local' | 'keep_remote',
): Promise<void> {
  const db = await getLocalDatabase();
  if (!db) return;

  const queue = new SqliteSyncQueue(db, userId);
  const entry = await queue.getEntryById(entryId);
  if (!entry) return;

  if (resolution === 'keep_local') {
    const outcome = await pushOutboxEntryToSupabase(userId, entry, { forceOverwrite: true });
    if (outcome.status === 'offline') {
      throw new Error('Connexion requise pour envoyer votre version locale sur le serveur.');
    }
    if (outcome.status === 'failed') {
      throw new Error(outcome.errorMessage);
    }
    await queue.markCompleted(entry.id);
    await syncWithRemote(userId);
    return;
  }

  // keep_remote : supprime la mutation conflictuelle locale et recharge la version serveur
  await queue.markCompleted(entry.id);
  if (entry.entityType === 'recipe') {
    const remote = await new SupabaseRecipeRepository().getById(userId, entry.entityId);
    const local = new SqliteRecipeRepository(db);
    if (remote) await local.upsertRecipe(remote, 'synced');
    else await local.hardDeleteLocal(userId, entry.entityId);
  } else if (entry.entityType === 'pantry_item') {
    const remoteItems = await new SupabasePantryRepository().listForUser(userId);
    const dirtyIds = await queue.getDirtyEntityIds('pantry_item');
    await new SqlitePantryRepository(db).replaceAllForUser(userId, remoteItems, dirtyIds);
  } else if (entry.entityType === 'shopping_list_item') {
    const remoteItems = await new SupabaseShoppingRepository().listForUser(userId);
    const dirtyIds = await queue.getDirtyEntityIds('shopping_list_item');
    await new SqliteShoppingRepository(db).replaceAllForUser(userId, remoteItems, dirtyIds);
  } else if (entry.entityType === 'meal_plan_entry') {
    const client = getSupabaseClient();
    const { data: remoteRow } = await client
      .from('meal_plan_entries')
      .select('*, meal_plans!inner(user_id)')
      .eq('id', entry.entityId)
      .eq('meal_plans.user_id', userId)
      .maybeSingle();
    const sqlitePlanning = new SqlitePlanningRepository(db, userId);
    if (remoteRow) {
      await sqlitePlanning.upsertEntry(
        mapMealPlanEntryRow(remoteRow as unknown as Parameters<typeof mapMealPlanEntryRow>[0]),
        userId,
        'synced',
      );
    } else {
      await sqlitePlanning.deleteEntry(userId, entry.entityId);
    }
  }
  await syncWithRemote(userId);
}

export async function retryFailedSyncEntries(userId: string): Promise<void> {
  const db = await getLocalDatabase();
  if (!db) return;
  const queue = new SqliteSyncQueue(db, userId);
  await queue.retryFailedEntries();
  await syncWithRemote(userId);
}

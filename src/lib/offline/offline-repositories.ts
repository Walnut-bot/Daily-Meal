import type { Ingredient } from '@/domain/entities/ingredient';
import type { PantryItem } from '@/domain/entities/pantry-item';
import type { MealPlan, MealPlanEntry } from '@/domain/entities/planning';
import type { Recipe } from '@/domain/entities/recipe';
import type { ShoppingListItem } from '@/domain/entities/shopping';
import type {
  CreatePersonalIngredientInput,
  IngredientRepository,
} from '@/domain/ports/ingredient-repository';
import type { PantryRepository, UpsertPantryItemInput } from '@/domain/ports/pantry-repository';
import type { PlanningRepository } from '@/domain/ports/planning-repository';
import type {
  RecipeListFilters,
  RecipeRepository,
  UpsertRecipeInput,
} from '@/domain/ports/recipe-repository';
import type { ShoppingRepository } from '@/domain/ports/shopping-repository';
import { isLikelyNetworkError } from '@/domain/services/sync-engine';
import { getLocalDatabase, getSyncMeta } from '@/lib/sqlite/database';
import {
  SqliteIngredientRepository,
  SqlitePantryRepository,
  SqlitePlanningRepository,
  SqliteRecipeRepository,
  SqliteShoppingRepository,
} from '@/lib/sqlite/sqlite-repositories';
import { SqliteSyncQueue } from '@/lib/sqlite/sqlite-sync-queue';
import { SupabaseIngredientRepository } from '@/lib/supabase/supabase-ingredient-repository';
import { SupabasePantryRepository } from '@/lib/supabase/supabase-pantry-repository';
import { SupabasePlanningRepository } from '@/lib/supabase/supabase-planning-repository';
import { SupabaseRecipeRepository } from '@/lib/supabase/supabase-recipe-repository';
import { SupabaseShoppingRepository } from '@/lib/supabase/supabase-shopping-repository';
import { generateClientUuid } from '@/lib/utils/uuid';
import { useSyncStore } from '@/store/sync-store';

async function updateStoreAfterQueueChange(userId: string, offline: boolean): Promise<void> {
  const db = await getLocalDatabase();
  if (!db) {
    useSyncStore.getState().setOffline(offline);
    return;
  }

  const queue = new SqliteSyncQueue(db, userId);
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
    lastError: offline ? 'Connexion absente : modifications enregistrées localement.' : null,
  });
}

// ============================================================================
// 1. OfflineIngredientRepository
// ============================================================================
export class OfflineIngredientRepository implements IngredientRepository {
  private readonly remote: SupabaseIngredientRepository;

  constructor(remote?: SupabaseIngredientRepository) {
    this.remote = remote ?? new SupabaseIngredientRepository();
  }

  async searchForUser(userId: string, query: string, limit = 35): Promise<Ingredient[]> {
    const db = await getLocalDatabase();
    if (!db) {
      return this.remote.searchForUser(userId, query, limit);
    }

    const local = new SqliteIngredientRepository(db);
    try {
      const remoteResults = await this.remote.searchForUser(userId, query, limit);
      await local.upsertMany(remoteResults);
      useSyncStore.getState().setOffline(false);
      return remoteResults;
    } catch (err) {
      if (!isLikelyNetworkError(err)) throw err;
      useSyncStore.getState().setOffline(true);
      return local.searchForUser(userId, query, limit);
    }
  }

  async findByNormalizedName(userId: string, normalizedName: string): Promise<Ingredient | null> {
    const db = await getLocalDatabase();
    if (!db) {
      return this.remote.findByNormalizedName(userId, normalizedName);
    }

    const local = new SqliteIngredientRepository(db);
    try {
      const remoteResult = await this.remote.findByNormalizedName(userId, normalizedName);
      if (remoteResult) {
        await local.upsertMany([remoteResult]);
      }
      return remoteResult;
    } catch (err) {
      if (!isLikelyNetworkError(err)) throw err;
      useSyncStore.getState().setOffline(true);
      return local.findByNormalizedName(userId, normalizedName);
    }
  }

  async getById(userId: string, ingredientId: string): Promise<Ingredient | null> {
    const db = await getLocalDatabase();
    if (!db) {
      return this.remote.getById(userId, ingredientId);
    }

    const local = new SqliteIngredientRepository(db);
    try {
      const remoteResult = await this.remote.getById(userId, ingredientId);
      if (remoteResult) {
        await local.upsertMany([remoteResult]);
      }
      return remoteResult;
    } catch (err) {
      if (!isLikelyNetworkError(err)) throw err;
      useSyncStore.getState().setOffline(true);
      return local.getById(userId, ingredientId);
    }
  }

  async createPersonalIngredient(input: CreatePersonalIngredientInput): Promise<Ingredient> {
    const db = await getLocalDatabase();
    if (!db) {
      return this.remote.createPersonalIngredient(input);
    }

    const local = new SqliteIngredientRepository(db);
    try {
      const created = await this.remote.createPersonalIngredient(input);
      await local.upsertMany([created]);
      return created;
    } catch (err) {
      if (!isLikelyNetworkError(err)) throw err;
      const localCreated = await local.createPersonalIngredient(input);
      const queue = new SqliteSyncQueue(db, input.userId);
      await queue.enqueue({
        entityType: 'ingredient',
        entityId: localCreated.id,
        operation: 'create',
        payloadJson: JSON.stringify(input),
        baseUpdatedAt: null,
        clientTimestamp: localCreated.updatedAt,
      });
      await updateStoreAfterQueueChange(input.userId, true);
      return localCreated;
    }
  }
}

// ============================================================================
// 2. OfflineRecipeRepository
// ============================================================================
export class OfflineRecipeRepository implements RecipeRepository {
  private readonly remote: SupabaseRecipeRepository;

  constructor(remote?: SupabaseRecipeRepository) {
    this.remote = remote ?? new SupabaseRecipeRepository();
  }

  async listForUser(userId: string, filters?: RecipeListFilters): Promise<Recipe[]> {
    const db = await getLocalDatabase();
    if (!db) {
      return this.remote.listForUser(userId, filters);
    }

    const local = new SqliteRecipeRepository(db);
    const queue = new SqliteSyncQueue(db, userId);

    try {
      const remoteRecipes = await this.remote.listForUser(userId, { includeDrafts: true });
      const dirtyIds = await queue.getDirtyEntityIds('recipe');
      await local.replaceAllForUser(userId, remoteRecipes, dirtyIds);
      useSyncStore.getState().setOffline(false);
      return local.listForUser(userId, filters);
    } catch (err) {
      if (!isLikelyNetworkError(err)) throw err;
      useSyncStore.getState().setOffline(true);
      return local.listForUser(userId, filters);
    }
  }

  async getById(userId: string, recipeId: string): Promise<Recipe | null> {
    const db = await getLocalDatabase();
    if (!db) {
      return this.remote.getById(userId, recipeId);
    }

    const local = new SqliteRecipeRepository(db);
    const queue = new SqliteSyncQueue(db, userId);
    const dirtyIds = await queue.getDirtyEntityIds('recipe');

    if (dirtyIds.has(recipeId)) {
      return local.getById(userId, recipeId);
    }

    try {
      const remoteRecipe = await this.remote.getById(userId, recipeId);
      if (remoteRecipe) {
        await local.upsertRecipe(remoteRecipe, 'synced');
        return remoteRecipe;
      }
      return local.getById(userId, recipeId);
    } catch (err) {
      if (!isLikelyNetworkError(err)) throw err;
      useSyncStore.getState().setOffline(true);
      return local.getById(userId, recipeId);
    }
  }

  async save(input: UpsertRecipeInput): Promise<Recipe> {
    const stableId = input.id ?? generateClientUuid();
    const stableInput: UpsertRecipeInput = { ...input, id: stableId };

    const db = await getLocalDatabase();
    if (!db) {
      return this.remote.save(stableInput);
    }

    const local = new SqliteRecipeRepository(db);
    const existingLocal = await local.getById(input.userId, stableId);
    const isCreate = !existingLocal;
    const baseUpdatedAt = existingLocal?.updatedAt ?? null;

    const savedLocal = await local.save(stableInput);
    const queue = new SqliteSyncQueue(db, input.userId);

    try {
      const savedRemote = await this.remote.save(stableInput);
      await local.upsertRecipe(savedRemote, 'synced');
      await updateStoreAfterQueueChange(input.userId, false);
      return savedRemote;
    } catch (err) {
      if (!isLikelyNetworkError(err)) {
        // Ne pas masquer une erreur métier/RLS derrière un succès local trompeur
        if (isCreate) {
          await local.hardDeleteLocal(input.userId, stableId);
        } else {
          await local.upsertRecipe(existingLocal, 'synced');
        }
        throw err;
      }

      await queue.enqueue({
        entityType: 'recipe',
        entityId: stableId,
        operation: isCreate ? 'create' : 'update',
        payloadJson: JSON.stringify(stableInput),
        baseUpdatedAt,
        clientTimestamp: savedLocal.updatedAt,
      });
      await updateStoreAfterQueueChange(input.userId, true);
      return savedLocal;
    }
  }

  async delete(userId: string, recipeId: string): Promise<void> {
    const db = await getLocalDatabase();
    if (!db) {
      await this.remote.delete(userId, recipeId);
      return;
    }

    const local = new SqliteRecipeRepository(db);
    const existingLocal = await local.getById(userId, recipeId);
    const baseUpdatedAt = existingLocal?.updatedAt ?? null;

    await local.delete(userId, recipeId);

    try {
      await this.remote.delete(userId, recipeId);
      await local.hardDeleteLocal(userId, recipeId);
      await updateStoreAfterQueueChange(userId, false);
    } catch (err) {
      if (!isLikelyNetworkError(err)) {
        if (existingLocal) {
          await local.upsertRecipe(existingLocal, 'synced');
        }
        throw err;
      }

      const queue = new SqliteSyncQueue(db, userId);
      await queue.enqueue({
        entityType: 'recipe',
        entityId: recipeId,
        operation: 'delete',
        payloadJson: JSON.stringify({ userId, recipeId }),
        baseUpdatedAt,
        clientTimestamp: new Date().toISOString(),
      });
      await updateStoreAfterQueueChange(userId, true);
    }
  }
}

// ============================================================================
// 3. OfflinePantryRepository
// ============================================================================
export class OfflinePantryRepository implements PantryRepository {
  private readonly remote: SupabasePantryRepository;

  constructor(remote?: SupabasePantryRepository) {
    this.remote = remote ?? new SupabasePantryRepository();
  }

  async listForUser(userId: string): Promise<PantryItem[]> {
    const db = await getLocalDatabase();
    if (!db) {
      return this.remote.listForUser(userId);
    }

    const local = new SqlitePantryRepository(db);
    const queue = new SqliteSyncQueue(db, userId);

    try {
      const remoteItems = await this.remote.listForUser(userId);
      const dirtyIds = await queue.getDirtyEntityIds('pantry_item');
      await local.replaceAllForUser(userId, remoteItems, dirtyIds);
      useSyncStore.getState().setOffline(false);
      return local.listForUser(userId);
    } catch (err) {
      if (!isLikelyNetworkError(err)) throw err;
      useSyncStore.getState().setOffline(true);
      return local.listForUser(userId);
    }
  }

  async getByIngredientId(userId: string, ingredientId: string): Promise<PantryItem | null> {
    const db = await getLocalDatabase();
    if (!db) {
      return this.remote.getByIngredientId(userId, ingredientId);
    }

    const local = new SqlitePantryRepository(db);
    try {
      const remoteItem = await this.remote.getByIngredientId(userId, ingredientId);
      if (remoteItem) {
        await local.upsertItem(remoteItem, 'synced');
      }
      return remoteItem;
    } catch (err) {
      if (!isLikelyNetworkError(err)) throw err;
      useSyncStore.getState().setOffline(true);
      return local.getByIngredientId(userId, ingredientId);
    }
  }

  async save(input: UpsertPantryItemInput): Promise<PantryItem> {
    const db = await getLocalDatabase();
    if (!db) {
      return this.remote.save(input);
    }

    const local = new SqlitePantryRepository(db);
    const existingLocal = await local.getByIngredientId(input.userId, input.ingredientId);
    const savedLocal = await local.save(input);

    try {
      const savedRemote = await this.remote.save(input);
      await local.upsertItem(savedRemote, 'synced');
      await updateStoreAfterQueueChange(input.userId, false);
      return savedRemote;
    } catch (err) {
      if (!isLikelyNetworkError(err)) {
        if (existingLocal) {
          await local.upsertItem(existingLocal, 'synced');
        } else {
          await local.delete(input.userId, savedLocal.id);
        }
        throw err;
      }

      const queue = new SqliteSyncQueue(db, input.userId);
      await queue.enqueue({
        entityType: 'pantry_item',
        entityId: savedLocal.id,
        operation: existingLocal ? 'update' : 'create',
        payloadJson: JSON.stringify(input),
        baseUpdatedAt: existingLocal?.updatedAt ?? null,
        clientTimestamp: savedLocal.updatedAt,
      });
      await updateStoreAfterQueueChange(input.userId, true);
      return savedLocal;
    }
  }

  async delete(userId: string, itemId: string): Promise<void> {
    const db = await getLocalDatabase();
    if (!db) {
      await this.remote.delete(userId, itemId);
      return;
    }

    const local = new SqlitePantryRepository(db);
    const existingLocal = await local.getById(userId, itemId);
    await local.delete(userId, itemId);

    try {
      await this.remote.delete(userId, itemId);
      await updateStoreAfterQueueChange(userId, false);
    } catch (err) {
      if (!isLikelyNetworkError(err)) {
        if (existingLocal) {
          await local.upsertItem(existingLocal, 'synced');
        }
        throw err;
      }

      const queue = new SqliteSyncQueue(db, userId);
      await queue.enqueue({
        entityType: 'pantry_item',
        entityId: itemId,
        operation: 'delete',
        payloadJson: JSON.stringify({ userId, itemId }),
        baseUpdatedAt: existingLocal?.updatedAt ?? null,
        clientTimestamp: new Date().toISOString(),
      });
      await updateStoreAfterQueueChange(userId, true);
    }
  }
}

// ============================================================================
// 4. OfflinePlanningRepository
// ============================================================================
export class OfflinePlanningRepository implements PlanningRepository {
  private readonly remote: SupabasePlanningRepository;

  constructor(remote?: SupabasePlanningRepository) {
    this.remote = remote ?? new SupabasePlanningRepository();
  }

  async listPlansForUser(userId: string): Promise<MealPlan[]> {
    const db = await getLocalDatabase();
    if (!db) {
      return this.remote.listPlansForUser(userId);
    }

    const local = new SqlitePlanningRepository(db, userId);
    const queue = new SqliteSyncQueue(db, userId);

    try {
      const remotePlans = await this.remote.listPlansForUser(userId);
      const dirtyIds = await queue.getDirtyEntityIds('meal_plan');
      await local.replacePlansForUser(userId, remotePlans, dirtyIds);
      useSyncStore.getState().setOffline(false);
      return local.listPlansForUser(userId);
    } catch (err) {
      if (!isLikelyNetworkError(err)) throw err;
      useSyncStore.getState().setOffline(true);
      return local.listPlansForUser(userId);
    }
  }

  async listEntriesForDateRange(
    userId: string,
    startDate: string,
    endDate: string,
  ): Promise<MealPlanEntry[]> {
    const db = await getLocalDatabase();
    if (!db) {
      return this.remote.listEntriesForDateRange(userId, startDate, endDate);
    }

    const local = new SqlitePlanningRepository(db, userId);
    const queue = new SqliteSyncQueue(db, userId);

    try {
      const remoteEntries = await this.remote.listEntriesForDateRange(userId, startDate, endDate);
      const dirtyIds = await queue.getDirtyEntityIds('meal_plan_entry');
      await local.replaceEntriesForDateRange(userId, startDate, endDate, remoteEntries, dirtyIds);
      useSyncStore.getState().setOffline(false);
      return local.listEntriesForDateRange(userId, startDate, endDate);
    } catch (err) {
      if (!isLikelyNetworkError(err)) throw err;
      useSyncStore.getState().setOffline(true);
      return local.listEntriesForDateRange(userId, startDate, endDate);
    }
  }

  async savePlan(plan: MealPlan): Promise<MealPlan> {
    const db = await getLocalDatabase();
    if (!db) {
      return this.remote.savePlan(plan);
    }

    const local = new SqlitePlanningRepository(db, plan.userId);
    await local.savePlan(plan);

    try {
      const savedRemote = await this.remote.savePlan(plan);
      await local.upsertPlan(savedRemote, 'synced');
      await updateStoreAfterQueueChange(plan.userId, false);
      return savedRemote;
    } catch (err) {
      if (!isLikelyNetworkError(err)) throw err;

      const queue = new SqliteSyncQueue(db, plan.userId);
      await queue.enqueue({
        entityType: 'meal_plan',
        entityId: plan.id,
        operation: 'create',
        payloadJson: JSON.stringify(plan),
        baseUpdatedAt: null,
        clientTimestamp: plan.updatedAt,
      });
      await updateStoreAfterQueueChange(plan.userId, true);
      return plan;
    }
  }

  async saveEntry(entry: MealPlanEntry): Promise<MealPlanEntry> {
    const db = await getLocalDatabase();
    if (!db) {
      return this.remote.saveEntry(entry);
    }

    const userIdRow = await db.getFirst<{ user_id: string }>(
      'SELECT user_id FROM meal_plans_cache WHERE id = ?',
      [entry.mealPlanId],
    );
    const ownerId = userIdRow?.user_id ?? '';
    const local = new SqlitePlanningRepository(db, ownerId);
    const existingLocal = ownerId ? await local.getEntryById(ownerId, entry.id) : null;
    await local.saveEntry(entry);

    try {
      const savedRemote = await this.remote.saveEntry(entry);
      if (ownerId) {
        await local.upsertEntry(savedRemote, ownerId, 'synced');
        await updateStoreAfterQueueChange(ownerId, false);
      }
      return savedRemote;
    } catch (err) {
      if (!isLikelyNetworkError(err)) throw err;
      if (ownerId) {
        const queue = new SqliteSyncQueue(db, ownerId);
        await queue.enqueue({
          entityType: 'meal_plan_entry',
          entityId: entry.id,
          operation: existingLocal ? 'update' : 'create',
          payloadJson: JSON.stringify(entry),
          baseUpdatedAt: existingLocal?.updatedAt ?? null,
          clientTimestamp: entry.updatedAt,
        });
        await updateStoreAfterQueueChange(ownerId, true);
      }
      return entry;
    }
  }

  async deleteEntry(userId: string, entryId: string): Promise<void> {
    const db = await getLocalDatabase();
    if (!db) {
      await this.remote.deleteEntry(userId, entryId);
      return;
    }

    const local = new SqlitePlanningRepository(db, userId);
    const existingLocal = await local.getEntryById(userId, entryId);
    await local.deleteEntry(userId, entryId);

    try {
      await this.remote.deleteEntry(userId, entryId);
      await updateStoreAfterQueueChange(userId, false);
    } catch (err) {
      if (!isLikelyNetworkError(err)) {
        if (existingLocal) {
          await local.upsertEntry(existingLocal, userId, 'synced');
        }
        throw err;
      }

      const queue = new SqliteSyncQueue(db, userId);
      await queue.enqueue({
        entityType: 'meal_plan_entry',
        entityId: entryId,
        operation: 'delete',
        payloadJson: JSON.stringify({ userId, entryId }),
        baseUpdatedAt: existingLocal?.updatedAt ?? null,
        clientTimestamp: new Date().toISOString(),
      });
      await updateStoreAfterQueueChange(userId, true);
    }
  }
}

// ============================================================================
// 5. OfflineShoppingRepository
// ============================================================================
export class OfflineShoppingRepository implements ShoppingRepository {
  private readonly remote: SupabaseShoppingRepository;

  constructor(remote?: SupabaseShoppingRepository) {
    this.remote = remote ?? new SupabaseShoppingRepository();
  }

  async listForUser(userId: string): Promise<ShoppingListItem[]> {
    const db = await getLocalDatabase();
    if (!db) {
      return this.remote.listForUser(userId);
    }

    const local = new SqliteShoppingRepository(db);
    const queue = new SqliteSyncQueue(db, userId);

    try {
      const remoteItems = await this.remote.listForUser(userId);
      const dirtyIds = await queue.getDirtyEntityIds('shopping_list_item');
      await local.replaceAllForUser(userId, remoteItems, dirtyIds);
      useSyncStore.getState().setOffline(false);
      return local.listForUser(userId);
    } catch (err) {
      if (!isLikelyNetworkError(err)) throw err;
      useSyncStore.getState().setOffline(true);
      return local.listForUser(userId);
    }
  }

  async saveMany(items: ShoppingListItem[]): Promise<ShoppingListItem[]> {
    if (items.length === 0) return [];
    const ownerId = items[0]?.userId ?? '';

    const db = await getLocalDatabase();
    if (!db) {
      return this.remote.saveMany(items);
    }

    const local = new SqliteShoppingRepository(db);
    const existingById = new Map<string, ShoppingListItem>();
    for (const item of items) {
      const found = await local.getById(item.userId, item.id);
      if (found) existingById.set(item.id, found);
    }
    await local.saveMany(items);

    try {
      const savedRemote = await this.remote.saveMany(items);
      for (const item of savedRemote) {
        await local.upsertItem(item, 'synced');
      }
      if (ownerId) await updateStoreAfterQueueChange(ownerId, false);
      return savedRemote;
    } catch (err) {
      if (!isLikelyNetworkError(err)) throw err;

      if (ownerId) {
        const queue = new SqliteSyncQueue(db, ownerId);
        for (const item of items) {
          const prev = existingById.get(item.id);
          await queue.enqueue({
            entityType: 'shopping_list_item',
            entityId: item.id,
            operation: prev ? 'update' : 'create',
            payloadJson: JSON.stringify(item),
            baseUpdatedAt: prev?.updatedAt ?? null,
            clientTimestamp: item.updatedAt,
          });
        }
        await updateStoreAfterQueueChange(ownerId, true);
      }
      return items;
    }
  }

  async togglePurchased(userId: string, itemId: string, isPurchased: boolean): Promise<void> {
    const db = await getLocalDatabase();
    if (!db) {
      await this.remote.togglePurchased(userId, itemId, isPurchased);
      return;
    }

    const local = new SqliteShoppingRepository(db);
    const existingLocal = await local.getById(userId, itemId);
    await local.togglePurchased(userId, itemId, isPurchased);

    try {
      await this.remote.togglePurchased(userId, itemId, isPurchased);
      const updatedLocal = await local.getById(userId, itemId);
      if (updatedLocal) {
        await local.upsertItem(updatedLocal, 'synced');
      }
      await updateStoreAfterQueueChange(userId, false);
    } catch (err) {
      if (!isLikelyNetworkError(err)) {
        if (existingLocal) await local.upsertItem(existingLocal, 'synced');
        throw err;
      }

      const updatedLocal = await local.getById(userId, itemId);
      if (updatedLocal) {
        const queue = new SqliteSyncQueue(db, userId);
        await queue.enqueue({
          entityType: 'shopping_list_item',
          entityId: itemId,
          operation: 'update',
          payloadJson: JSON.stringify(updatedLocal),
          baseUpdatedAt: existingLocal?.updatedAt ?? null,
          clientTimestamp: updatedLocal.updatedAt,
        });
        await updateStoreAfterQueueChange(userId, true);
      }
    }
  }

  async delete(userId: string, itemId: string): Promise<void> {
    const db = await getLocalDatabase();
    if (!db) {
      await this.remote.delete(userId, itemId);
      return;
    }

    const local = new SqliteShoppingRepository(db);
    const existingLocal = await local.getById(userId, itemId);
    await local.delete(userId, itemId);

    try {
      await this.remote.delete(userId, itemId);
      await updateStoreAfterQueueChange(userId, false);
    } catch (err) {
      if (!isLikelyNetworkError(err)) {
        if (existingLocal) await local.upsertItem(existingLocal, 'synced');
        throw err;
      }

      const queue = new SqliteSyncQueue(db, userId);
      await queue.enqueue({
        entityType: 'shopping_list_item',
        entityId: itemId,
        operation: 'delete',
        payloadJson: JSON.stringify({ userId, itemId }),
        baseUpdatedAt: existingLocal?.updatedAt ?? null,
        clientTimestamp: new Date().toISOString(),
      });
      await updateStoreAfterQueueChange(userId, true);
    }
  }
}

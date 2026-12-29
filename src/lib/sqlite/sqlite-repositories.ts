import type { Ingredient } from '@/domain/entities/ingredient';
import type { PantryItem, PantryQuantity } from '@/domain/entities/pantry-item';
import type { MealPlan, MealPlanEntry } from '@/domain/entities/planning';
import type { Recipe, RecipeIngredient, RecipeStep } from '@/domain/entities/recipe';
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
import { normalizeIngredientName } from '@/domain/services/ingredient-normalizer';
import {
  toIngredientCategory,
  toMealType,
  toNullableDifficulty,
  toNullableUnit,
} from '@/lib/supabase/mappers';
import { generateClientUuid } from '@/lib/utils/uuid';

import type { LocalSqlExecutor } from './database';

interface IngredientCacheRow {
  id: string;
  user_id: string | null;
  name: string;
  normalized_name: string;
  category: string;
  default_unit: string | null;
  created_at: string;
  updated_at: string;
}

interface RecipeCacheRow {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  preparation_time: number | null;
  cooking_time: number | null;
  servings: number | null;
  difficulty: string | null;
  instructions_json: string;
  ingredients_json: string;
  image_url: string | null;
  is_draft: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  sync_state: string;
}

interface PantryCacheRow {
  id: string;
  user_id: string;
  ingredient_id: string;
  ingredient_name: string;
  ingredient_category: string;
  quantity_state: string;
  quantity: number | null;
  unit: string | null;
  expiration_date: string | null;
  created_at: string;
  updated_at: string;
  sync_state: string;
}

interface MealPlanCacheRow {
  id: string;
  user_id: string;
  name: string;
  start_date: string;
  end_date: string;
  created_at: string;
  updated_at: string;
  sync_state: string;
}

interface MealPlanEntryCacheRow {
  id: string;
  meal_plan_id: string;
  user_id: string;
  recipe_id: string;
  meal_date: string;
  meal_type: string;
  servings: number;
  created_at: string;
  updated_at: string;
  sync_state: string;
}

interface ShoppingCacheRow {
  id: string;
  user_id: string;
  ingredient_id: string | null;
  custom_label: string | null;
  display_name: string;
  category: string;
  quantity: number | null;
  unit: string | null;
  is_purchased: number;
  created_at: string;
  updated_at: string;
  sync_state: string;
}

function mapIngredientCacheRow(row: IngredientCacheRow): Ingredient {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    normalizedName: row.normalized_name,
    category: toIngredientCategory(row.category),
    defaultUnit: toNullableUnit(row.default_unit),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRecipeCacheRow(row: RecipeCacheRow): Recipe {
  let instructions: RecipeStep[] = [];
  let ingredients: RecipeIngredient[] = [];
  try {
    const parsedSteps = JSON.parse(row.instructions_json) as unknown;
    if (Array.isArray(parsedSteps)) instructions = parsedSteps as RecipeStep[];
  } catch {
    instructions = [];
  }
  try {
    const parsedIngredients = JSON.parse(row.ingredients_json) as unknown;
    if (Array.isArray(parsedIngredients)) ingredients = parsedIngredients as RecipeIngredient[];
  } catch {
    ingredients = [];
  }

  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    description: row.description,
    preparationTimeMinutes: row.preparation_time,
    cookingTimeMinutes: row.cooking_time,
    servings: row.servings,
    difficulty: toNullableDifficulty(row.difficulty),
    instructions,
    ingredients,
    imageUrl: row.image_url,
    isDraft: row.is_draft === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function mapPantryCacheRow(row: PantryCacheRow): PantryItem {
  const unit = toNullableUnit(row.unit);
  let quantity: PantryQuantity;
  if (row.quantity_state === 'depleted') {
    quantity = { state: 'depleted' };
  } else if (
    row.quantity_state === 'known' &&
    row.quantity !== null &&
    row.quantity > 0 &&
    unit !== null
  ) {
    quantity = { state: 'known', value: row.quantity, unit };
  } else {
    quantity = { state: 'unknown' };
  }

  return {
    id: row.id,
    userId: row.user_id,
    ingredientId: row.ingredient_id,
    ingredientName: row.ingredient_name,
    ingredientCategory: toIngredientCategory(row.ingredient_category),
    quantity,
    expirationDate: row.expiration_date,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMealPlanCacheRow(row: MealPlanCacheRow): MealPlan {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    startDate: row.start_date,
    endDate: row.end_date,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMealPlanEntryCacheRow(row: MealPlanEntryCacheRow): MealPlanEntry {
  return {
    id: row.id,
    mealPlanId: row.meal_plan_id,
    recipeId: row.recipe_id,
    mealDate: row.meal_date,
    mealType: toMealType(row.meal_type),
    servings: row.servings,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapShoppingCacheRow(row: ShoppingCacheRow): ShoppingListItem {
  return {
    id: row.id,
    userId: row.user_id,
    ingredientId: row.ingredient_id,
    customLabel: row.custom_label,
    displayName: row.display_name,
    category: toIngredientCategory(row.category),
    quantity: row.quantity,
    unit: toNullableUnit(row.unit),
    isPurchased: row.is_purchased === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ============================================================================
// 1. SqliteIngredientRepository
// ============================================================================
export class SqliteIngredientRepository implements IngredientRepository {
  constructor(private readonly db: LocalSqlExecutor) {}

  async upsertMany(ingredients: readonly Ingredient[]): Promise<void> {
    for (const ing of ingredients) {
      await this.db.run(
        `INSERT INTO ingredients_cache
         (id, user_id, name, normalized_name, category, default_unit, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           user_id = excluded.user_id,
           name = excluded.name,
           normalized_name = excluded.normalized_name,
           category = excluded.category,
           default_unit = excluded.default_unit,
           updated_at = excluded.updated_at`,
        [
          ing.id,
          ing.userId,
          ing.name,
          ing.normalizedName,
          ing.category,
          ing.defaultUnit,
          ing.createdAt,
          ing.updatedAt,
        ],
      );
    }
  }

  async searchForUser(userId: string, query: string, limit = 35): Promise<Ingredient[]> {
    const normalizedQuery = normalizeIngredientName(query);
    if (!normalizedQuery) {
      const rows = await this.db.getAll<IngredientCacheRow>(
        `SELECT * FROM ingredients_cache
         WHERE user_id IS NULL OR user_id = ?
         ORDER BY name ASC
         LIMIT ?`,
        [userId, limit],
      );
      return rows.map(mapIngredientCacheRow);
    }

    const pattern = `%${normalizedQuery}%`;
    const rows = await this.db.getAll<IngredientCacheRow>(
      `SELECT * FROM ingredients_cache
       WHERE (user_id IS NULL OR user_id = ?)
         AND (normalized_name LIKE ? OR LOWER(name) LIKE ?)
       ORDER BY
         CASE WHEN normalized_name = ? THEN 0
              WHEN normalized_name LIKE ? THEN 1
              ELSE 2 END,
         name ASC
       LIMIT ?`,
      [
        userId,
        pattern,
        `%${query.trim().toLowerCase()}%`,
        normalizedQuery,
        `${normalizedQuery}%`,
        limit,
      ],
    );
    return rows.map(mapIngredientCacheRow);
  }

  async findByNormalizedName(userId: string, normalizedName: string): Promise<Ingredient | null> {
    const row = await this.db.getFirst<IngredientCacheRow>(
      `SELECT * FROM ingredients_cache
       WHERE (user_id IS NULL OR user_id = ?) AND normalized_name = ?
       ORDER BY CASE WHEN user_id IS NULL THEN 0 ELSE 1 END
       LIMIT 1`,
      [userId, normalizedName],
    );
    return row ? mapIngredientCacheRow(row) : null;
  }

  async getById(userId: string, ingredientId: string): Promise<Ingredient | null> {
    const row = await this.db.getFirst<IngredientCacheRow>(
      `SELECT * FROM ingredients_cache
       WHERE id = ? AND (user_id IS NULL OR user_id = ?)`,
      [ingredientId, userId],
    );
    return row ? mapIngredientCacheRow(row) : null;
  }

  async createPersonalIngredient(input: CreatePersonalIngredientInput): Promise<Ingredient> {
    const normalizedName = normalizeIngredientName(input.name);
    const existing = await this.findByNormalizedName(input.userId, normalizedName);
    if (existing) {
      return existing;
    }

    const nowIso = new Date().toISOString();
    const ingredient: Ingredient = {
      id: generateClientUuid(),
      userId: input.userId,
      name: input.name.trim(),
      normalizedName,
      category: input.category,
      defaultUnit: input.defaultUnit,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await this.upsertMany([ingredient]);
    return ingredient;
  }
}

// ============================================================================
// 2. SqliteRecipeRepository
// ============================================================================
export class SqliteRecipeRepository implements RecipeRepository {
  constructor(private readonly db: LocalSqlExecutor) {}

  async upsertRecipe(recipe: Recipe, syncState: 'synced' | 'dirty' = 'synced'): Promise<void> {
    await this.db.run(
      `INSERT INTO recipes_cache
       (id, user_id, title, description, preparation_time, cooking_time, servings, difficulty,
        instructions_json, ingredients_json, image_url, is_draft, created_at, updated_at, deleted_at, sync_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title,
         description = excluded.description,
         preparation_time = excluded.preparation_time,
         cooking_time = excluded.cooking_time,
         servings = excluded.servings,
         difficulty = excluded.difficulty,
         instructions_json = excluded.instructions_json,
         ingredients_json = excluded.ingredients_json,
         image_url = excluded.image_url,
         is_draft = excluded.is_draft,
         updated_at = excluded.updated_at,
         deleted_at = excluded.deleted_at,
         sync_state = excluded.sync_state`,
      [
        recipe.id,
        recipe.userId,
        recipe.title,
        recipe.description,
        recipe.preparationTimeMinutes,
        recipe.cookingTimeMinutes,
        recipe.servings,
        recipe.difficulty,
        JSON.stringify(recipe.instructions),
        JSON.stringify(recipe.ingredients),
        recipe.imageUrl,
        recipe.isDraft ? 1 : 0,
        recipe.createdAt,
        recipe.updatedAt,
        recipe.deletedAt,
        syncState,
      ],
    );
  }

  async replaceAllForUser(
    userId: string,
    remoteRecipes: readonly Recipe[],
    dirtyIds: ReadonlySet<string>,
  ): Promise<void> {
    const remoteIds = new Set(remoteRecipes.map((r) => r.id));

    for (const recipe of remoteRecipes) {
      if (dirtyIds.has(recipe.id)) continue;
      await this.upsertRecipe(recipe, 'synced');
    }

    // Retirer du cache local les recettes supprimées sur le serveur (hors modifications locales en attente)
    const localRows = await this.db.getAll<{ id: string }>(
      'SELECT id FROM recipes_cache WHERE user_id = ?',
      [userId],
    );
    for (const row of localRows) {
      if (!remoteIds.has(row.id) && !dirtyIds.has(row.id)) {
        await this.db.run('DELETE FROM recipes_cache WHERE id = ? AND user_id = ?', [
          row.id,
          userId,
        ]);
      }
    }
  }

  async hardDeleteLocal(userId: string, recipeId: string): Promise<void> {
    await this.db.run('DELETE FROM recipes_cache WHERE id = ? AND user_id = ?', [recipeId, userId]);
  }

  async listForUser(userId: string, filters?: RecipeListFilters): Promise<Recipe[]> {
    const includeDrafts = filters?.includeDrafts ?? true;
    const rows = includeDrafts
      ? await this.db.getAll<RecipeCacheRow>(
          `SELECT * FROM recipes_cache
           WHERE user_id = ? AND deleted_at IS NULL
           ORDER BY updated_at DESC`,
          [userId],
        )
      : await this.db.getAll<RecipeCacheRow>(
          `SELECT * FROM recipes_cache
           WHERE user_id = ? AND deleted_at IS NULL AND is_draft = 0
           ORDER BY updated_at DESC`,
          [userId],
        );

    return rows.map(mapRecipeCacheRow);
  }

  async getById(userId: string, recipeId: string): Promise<Recipe | null> {
    const row = await this.db.getFirst<RecipeCacheRow>(
      `SELECT * FROM recipes_cache WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
      [recipeId, userId],
    );
    return row ? mapRecipeCacheRow(row) : null;
  }

  async save(input: UpsertRecipeInput): Promise<Recipe> {
    const id = input.id ?? generateClientUuid();
    const existing = await this.getById(input.userId, id);
    const nowIso = new Date().toISOString();

    let imageUrl = existing?.imageUrl ?? null;
    if (input.imageChange?.kind === 'upload') {
      imageUrl = input.imageChange.localUri;
    } else if (input.imageChange?.kind === 'remove') {
      imageUrl = null;
    }

    // Résolution des noms d'ingrédients depuis le cache local
    const ingredients: RecipeIngredient[] = [];
    for (const ri of input.ingredients) {
      const ingRow = await this.db.getFirst<{ name: string }>(
        'SELECT name FROM ingredients_cache WHERE id = ?',
        [ri.ingredientId],
      );
      ingredients.push({
        id: generateClientUuid(),
        ingredientId: ri.ingredientId,
        ingredientName: ingRow?.name ?? 'Ingrédient',
        quantity: ri.quantity,
        unit: ri.unit,
        isOptional: ri.isOptional,
      });
    }

    const recipe: Recipe = {
      id,
      userId: input.userId,
      title: input.title.trim(),
      description: input.description?.trim() ? input.description.trim() : null,
      preparationTimeMinutes: input.preparationTimeMinutes,
      cookingTimeMinutes: input.cookingTimeMinutes,
      servings: input.servings,
      difficulty: input.difficulty,
      instructions: input.instructions.map((s, idx) => ({
        order: idx + 1,
        instruction: s.instruction.trim(),
      })),
      ingredients,
      imageUrl,
      isDraft: input.isDraft,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };

    await this.upsertRecipe(recipe, 'dirty');
    return recipe;
  }

  async delete(userId: string, recipeId: string): Promise<void> {
    const nowIso = new Date().toISOString();
    await this.db.run(
      'UPDATE recipes_cache SET deleted_at = ?, updated_at = ?, sync_state = ? WHERE id = ? AND user_id = ?',
      [nowIso, nowIso, 'dirty', recipeId, userId],
    );
  }
}

// ============================================================================
// 3. SqlitePantryRepository
// ============================================================================
export class SqlitePantryRepository implements PantryRepository {
  constructor(private readonly db: LocalSqlExecutor) {}

  async upsertItem(item: PantryItem, syncState: 'synced' | 'dirty' = 'synced'): Promise<void> {
    await this.db.run(
      `INSERT INTO pantry_items_cache
       (id, user_id, ingredient_id, ingredient_name, ingredient_category, quantity_state, quantity, unit,
        expiration_date, created_at, updated_at, sync_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, ingredient_id) DO UPDATE SET
         id = excluded.id,
         ingredient_name = excluded.ingredient_name,
         ingredient_category = excluded.ingredient_category,
         quantity_state = excluded.quantity_state,
         quantity = excluded.quantity,
         unit = excluded.unit,
         expiration_date = excluded.expiration_date,
         updated_at = excluded.updated_at,
         sync_state = excluded.sync_state`,
      [
        item.id,
        item.userId,
        item.ingredientId,
        item.ingredientName,
        item.ingredientCategory,
        item.quantity.state,
        item.quantity.state === 'known' ? item.quantity.value : null,
        item.quantity.state === 'known' ? item.quantity.unit : null,
        item.expirationDate,
        item.createdAt,
        item.updatedAt,
        syncState,
      ],
    );
  }

  async replaceAllForUser(
    userId: string,
    remoteItems: readonly PantryItem[],
    dirtyIds: ReadonlySet<string>,
  ): Promise<void> {
    const remoteIds = new Set(remoteItems.map((i) => i.id));
    for (const item of remoteItems) {
      if (dirtyIds.has(item.id)) continue;
      await this.upsertItem(item, 'synced');
    }

    const localRows = await this.db.getAll<{ id: string }>(
      'SELECT id FROM pantry_items_cache WHERE user_id = ?',
      [userId],
    );
    for (const row of localRows) {
      if (!remoteIds.has(row.id) && !dirtyIds.has(row.id)) {
        await this.db.run('DELETE FROM pantry_items_cache WHERE id = ? AND user_id = ?', [
          row.id,
          userId,
        ]);
      }
    }
  }

  async listForUser(userId: string): Promise<PantryItem[]> {
    const rows = await this.db.getAll<PantryCacheRow>(
      'SELECT * FROM pantry_items_cache WHERE user_id = ? ORDER BY updated_at DESC',
      [userId],
    );
    return rows.map(mapPantryCacheRow);
  }

  async getByIngredientId(userId: string, ingredientId: string): Promise<PantryItem | null> {
    const row = await this.db.getFirst<PantryCacheRow>(
      'SELECT * FROM pantry_items_cache WHERE user_id = ? AND ingredient_id = ?',
      [userId, ingredientId],
    );
    return row ? mapPantryCacheRow(row) : null;
  }

  async getById(userId: string, itemId: string): Promise<PantryItem | null> {
    const row = await this.db.getFirst<PantryCacheRow>(
      'SELECT * FROM pantry_items_cache WHERE user_id = ? AND id = ?',
      [userId, itemId],
    );
    return row ? mapPantryCacheRow(row) : null;
  }

  async save(input: UpsertPantryItemInput): Promise<PantryItem> {
    const existing = await this.getByIngredientId(input.userId, input.ingredientId);
    const ingMeta = await this.db.getFirst<{ name: string; category: string }>(
      'SELECT name, category FROM ingredients_cache WHERE id = ?',
      [input.ingredientId],
    );
    const nowIso = new Date().toISOString();

    const item: PantryItem = {
      id: existing?.id ?? generateClientUuid(),
      userId: input.userId,
      ingredientId: input.ingredientId,
      ingredientName: ingMeta?.name ?? existing?.ingredientName ?? 'Ingrédient',
      ingredientCategory: ingMeta
        ? toIngredientCategory(ingMeta.category)
        : (existing?.ingredientCategory ?? 'other'),
      quantity: input.quantity,
      expirationDate: input.expirationDate,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };

    await this.upsertItem(item, 'dirty');
    return item;
  }

  async delete(userId: string, itemId: string): Promise<void> {
    await this.db.run('DELETE FROM pantry_items_cache WHERE id = ? AND user_id = ?', [
      itemId,
      userId,
    ]);
  }
}

// ============================================================================
// 4. SqlitePlanningRepository
// ============================================================================
export class SqlitePlanningRepository implements PlanningRepository {
  constructor(
    private readonly db: LocalSqlExecutor,
    private readonly userId: string,
  ) {}

  async upsertPlan(plan: MealPlan, syncState: 'synced' | 'dirty' = 'synced'): Promise<void> {
    await this.db.run(
      `INSERT INTO meal_plans_cache
       (id, user_id, name, start_date, end_date, created_at, updated_at, sync_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         start_date = excluded.start_date,
         end_date = excluded.end_date,
         updated_at = excluded.updated_at,
         sync_state = excluded.sync_state`,
      [
        plan.id,
        plan.userId,
        plan.name,
        plan.startDate,
        plan.endDate,
        plan.createdAt,
        plan.updatedAt,
        syncState,
      ],
    );
  }

  async upsertEntry(
    entry: MealPlanEntry,
    userId: string,
    syncState: 'synced' | 'dirty' = 'synced',
  ): Promise<void> {
    await this.db.run(
      `INSERT INTO meal_plan_entries_cache
       (id, meal_plan_id, user_id, recipe_id, meal_date, meal_type, servings, created_at, updated_at, sync_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         meal_plan_id = excluded.meal_plan_id,
         recipe_id = excluded.recipe_id,
         meal_date = excluded.meal_date,
         meal_type = excluded.meal_type,
         servings = excluded.servings,
         updated_at = excluded.updated_at,
         sync_state = excluded.sync_state`,
      [
        entry.id,
        entry.mealPlanId,
        userId,
        entry.recipeId,
        entry.mealDate,
        entry.mealType,
        entry.servings,
        entry.createdAt,
        entry.updatedAt,
        syncState,
      ],
    );
  }

  async replacePlansForUser(
    userId: string,
    remotePlans: readonly MealPlan[],
    dirtyPlanIds: ReadonlySet<string>,
  ): Promise<void> {
    const remoteIds = new Set(remotePlans.map((p) => p.id));
    for (const plan of remotePlans) {
      if (dirtyPlanIds.has(plan.id)) continue;
      await this.upsertPlan(plan, 'synced');
    }
    const localRows = await this.db.getAll<{ id: string }>(
      'SELECT id FROM meal_plans_cache WHERE user_id = ?',
      [userId],
    );
    for (const row of localRows) {
      if (!remoteIds.has(row.id) && !dirtyPlanIds.has(row.id)) {
        await this.db.run('DELETE FROM meal_plans_cache WHERE id = ? AND user_id = ?', [
          row.id,
          userId,
        ]);
      }
    }
  }

  async replaceEntriesForDateRange(
    userId: string,
    startDate: string,
    endDate: string,
    remoteEntries: readonly MealPlanEntry[],
    dirtyEntryIds: ReadonlySet<string>,
  ): Promise<void> {
    const remoteIds = new Set(remoteEntries.map((e) => e.id));
    for (const entry of remoteEntries) {
      if (dirtyEntryIds.has(entry.id)) continue;
      await this.upsertEntry(entry, userId, 'synced');
    }
    const localRows = await this.db.getAll<{ id: string }>(
      `SELECT id FROM meal_plan_entries_cache
       WHERE user_id = ? AND meal_date >= ? AND meal_date <= ?`,
      [userId, startDate, endDate],
    );
    for (const row of localRows) {
      if (!remoteIds.has(row.id) && !dirtyEntryIds.has(row.id)) {
        await this.db.run('DELETE FROM meal_plan_entries_cache WHERE id = ? AND user_id = ?', [
          row.id,
          userId,
        ]);
      }
    }
  }

  async listPlansForUser(userId: string): Promise<MealPlan[]> {
    const rows = await this.db.getAll<MealPlanCacheRow>(
      'SELECT * FROM meal_plans_cache WHERE user_id = ? ORDER BY start_date DESC',
      [userId],
    );
    return rows.map(mapMealPlanCacheRow);
  }

  async listEntriesForDateRange(
    userId: string,
    startDate: string,
    endDate: string,
  ): Promise<MealPlanEntry[]> {
    const rows = await this.db.getAll<MealPlanEntryCacheRow>(
      `SELECT * FROM meal_plan_entries_cache
       WHERE user_id = ? AND meal_date >= ? AND meal_date <= ?
       ORDER BY meal_date ASC, created_at ASC`,
      [userId, startDate, endDate],
    );
    return rows.map(mapMealPlanEntryCacheRow);
  }

  async getEntryById(userId: string, entryId: string): Promise<MealPlanEntry | null> {
    const row = await this.db.getFirst<MealPlanEntryCacheRow>(
      'SELECT * FROM meal_plan_entries_cache WHERE id = ? AND user_id = ?',
      [entryId, userId],
    );
    return row ? mapMealPlanEntryCacheRow(row) : null;
  }

  async savePlan(plan: MealPlan): Promise<MealPlan> {
    await this.upsertPlan(plan, 'dirty');
    return plan;
  }

  async saveEntry(entry: MealPlanEntry): Promise<MealPlanEntry> {
    await this.upsertEntry(entry, this.userId, 'dirty');
    return entry;
  }

  async deleteEntry(userId: string, entryId: string): Promise<void> {
    await this.db.run('DELETE FROM meal_plan_entries_cache WHERE id = ? AND user_id = ?', [
      entryId,
      userId,
    ]);
  }
}

// ============================================================================
// 5. SqliteShoppingRepository
// ============================================================================
export class SqliteShoppingRepository implements ShoppingRepository {
  constructor(private readonly db: LocalSqlExecutor) {}

  async upsertItem(
    item: ShoppingListItem,
    syncState: 'synced' | 'dirty' = 'synced',
  ): Promise<void> {
    await this.db.run(
      `INSERT INTO shopping_list_items_cache
       (id, user_id, ingredient_id, custom_label, display_name, category, quantity, unit,
        is_purchased, created_at, updated_at, sync_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         ingredient_id = excluded.ingredient_id,
         custom_label = excluded.custom_label,
         display_name = excluded.display_name,
         category = excluded.category,
         quantity = excluded.quantity,
         unit = excluded.unit,
         is_purchased = excluded.is_purchased,
         updated_at = excluded.updated_at,
         sync_state = excluded.sync_state`,
      [
        item.id,
        item.userId,
        item.ingredientId,
        item.customLabel,
        item.displayName,
        item.category,
        item.quantity,
        item.unit,
        item.isPurchased ? 1 : 0,
        item.createdAt,
        item.updatedAt,
        syncState,
      ],
    );
  }

  async replaceAllForUser(
    userId: string,
    remoteItems: readonly ShoppingListItem[],
    dirtyIds: ReadonlySet<string>,
  ): Promise<void> {
    const remoteIds = new Set(remoteItems.map((i) => i.id));
    for (const item of remoteItems) {
      if (dirtyIds.has(item.id)) continue;
      await this.upsertItem(item, 'synced');
    }

    const localRows = await this.db.getAll<{ id: string }>(
      'SELECT id FROM shopping_list_items_cache WHERE user_id = ?',
      [userId],
    );
    for (const row of localRows) {
      if (!remoteIds.has(row.id) && !dirtyIds.has(row.id)) {
        await this.db.run('DELETE FROM shopping_list_items_cache WHERE id = ? AND user_id = ?', [
          row.id,
          userId,
        ]);
      }
    }
  }

  async listForUser(userId: string): Promise<ShoppingListItem[]> {
    const rows = await this.db.getAll<ShoppingCacheRow>(
      `SELECT * FROM shopping_list_items_cache
       WHERE user_id = ?
       ORDER BY is_purchased ASC, created_at DESC`,
      [userId],
    );
    return rows.map(mapShoppingCacheRow);
  }

  async getById(userId: string, itemId: string): Promise<ShoppingListItem | null> {
    const row = await this.db.getFirst<ShoppingCacheRow>(
      'SELECT * FROM shopping_list_items_cache WHERE id = ? AND user_id = ?',
      [itemId, userId],
    );
    return row ? mapShoppingCacheRow(row) : null;
  }

  async saveMany(items: ShoppingListItem[]): Promise<ShoppingListItem[]> {
    for (const item of items) {
      await this.upsertItem(item, 'dirty');
    }
    return items;
  }

  async togglePurchased(userId: string, itemId: string, isPurchased: boolean): Promise<void> {
    const nowIso = new Date().toISOString();
    await this.db.run(
      `UPDATE shopping_list_items_cache
       SET is_purchased = ?, updated_at = ?, sync_state = 'dirty'
       WHERE id = ? AND user_id = ?`,
      [isPurchased ? 1 : 0, nowIso, itemId, userId],
    );
  }

  async delete(userId: string, itemId: string): Promise<void> {
    await this.db.run('DELETE FROM shopping_list_items_cache WHERE id = ? AND user_id = ?', [
      itemId,
      userId,
    ]);
  }
}

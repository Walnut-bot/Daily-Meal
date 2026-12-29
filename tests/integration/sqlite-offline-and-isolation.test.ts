import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';

import type { Ingredient } from '@/domain/entities/ingredient';
import type { LocalSqlExecutor, SqlParam } from '@/lib/sqlite/database';
import { LOCAL_SQLITE_SCHEMA_SQL } from '@/lib/sqlite/schema';
import {
  SqliteIngredientRepository,
  SqlitePantryRepository,
  SqlitePlanningRepository,
  SqliteRecipeRepository,
  SqliteShoppingRepository,
} from '@/lib/sqlite/sqlite-repositories';
import { SqliteSyncQueue } from '@/lib/sqlite/sqlite-sync-queue';

function createInMemorySqliteExecutor(): LocalSqlExecutor {
  const db = new DatabaseSync(':memory:');
  db.exec(LOCAL_SQLITE_SCHEMA_SQL);

  return {
    exec: async (sql: string) => {
      db.exec(sql);
    },
    run: async (sql: string, params: readonly SqlParam[] = []) => {
      const stmt = db.prepare(sql);
      stmt.run(...params);
    },
    getFirst: async <T>(sql: string, params: readonly SqlParam[] = []) => {
      const stmt = db.prepare(sql);
      const row = stmt.get(...params);
      return (row ?? null) as T | null;
    },
    getAll: async <T>(sql: string, params: readonly SqlParam[] = []) => {
      const stmt = db.prepare(sql);
      return stmt.all(...params) as T[];
    },
  };
}

const NOW = '2026-12-28T12:00:00.000Z';

const GLOBAL_TOMATO: Ingredient = {
  id: 'global-tomate',
  userId: null,
  name: 'Tomate',
  normalizedName: 'tomate',
  category: 'produce',
  defaultUnit: 'piece',
  createdAt: NOW,
  updatedAt: NOW,
};

describe('intégration SQLite réelle : cycle CRUD, isolation et sync_outbox (Phase 13)', () => {
  let db: LocalSqlExecutor;
  let ingredients: SqliteIngredientRepository;
  let recipes: SqliteRecipeRepository;
  let pantry: SqlitePantryRepository;
  let shopping: SqliteShoppingRepository;

  beforeEach(async () => {
    db = createInMemorySqliteExecutor();
    ingredients = new SqliteIngredientRepository(db);
    recipes = new SqliteRecipeRepository(db);
    pantry = new SqlitePantryRepository(db);
    shopping = new SqliteShoppingRepository(db);
    await ingredients.upsertMany([GLOBAL_TOMATO]);
  });

  it('gère le cycle complet d’une recette (brouillon -> publiée -> modifiée -> supprimée hors ligne)', async () => {
    const draft = await recipes.save({
      id: 'rec-1',
      userId: 'user-a',
      title: 'Soupe improvisée',
      description: null,
      preparationTimeMinutes: null,
      cookingTimeMinutes: null,
      servings: null,
      difficulty: null,
      instructions: [],
      ingredients: [],
      isDraft: true,
    });
    expect(draft.isDraft).toBe(true);
    expect(await recipes.listForUser('user-a', { includeDrafts: false })).toHaveLength(0);
    expect(await recipes.listForUser('user-a', { includeDrafts: true })).toHaveLength(1);

    const published = await recipes.save({
      id: 'rec-1',
      userId: 'user-a',
      title: 'Soupe de tomates maison',
      description: 'Chaude et simple',
      preparationTimeMinutes: 10,
      cookingTimeMinutes: 20,
      servings: 4,
      difficulty: 'easy',
      instructions: [{ order: 1, instruction: 'Mixer et cuire.' }],
      ingredients: [
        { ingredientId: 'global-tomate', quantity: 4, unit: 'piece', isOptional: false },
      ],
      isDraft: false,
    });
    expect(published.isDraft).toBe(false);
    expect(published.ingredients[0]?.ingredientName).toBe('Tomate');
    expect(await recipes.listForUser('user-a', { includeDrafts: false })).toHaveLength(1);

    await recipes.delete('user-a', 'rec-1');
    expect(await recipes.listForUser('user-a', { includeDrafts: true })).toHaveLength(0);
  });

  it('crée un ingrédient personnel sans doublon ni pollution du catalogue global ou des autres comptes', async () => {
    const first = await ingredients.createPersonalIngredient({
      userId: 'user-a',
      name: 'Piment oiseau maison',
      category: 'condiments_spices',
      defaultUnit: 'piece',
    });
    expect(first.userId).toBe('user-a');

    // Même nom avec majuscules/espaces -> retourne l'existant sans doublon
    const duplicate = await ingredients.createPersonalIngredient({
      userId: 'user-a',
      name: '  piment  oiseau maison  ',
      category: 'condiments_spices',
      defaultUnit: 'piece',
    });
    expect(duplicate.id).toBe(first.id);

    // user-b ne voit que le catalogue global, jamais l'ingrédient personnel de user-a
    const userBVisible = await ingredients.searchForUser('user-b', 'piment');
    expect(userBVisible).toHaveLength(0);

    // Le catalogue global reste intact
    const tomatoGlobal = await ingredients.findByNormalizedName('user-b', 'tomate');
    expect(tomatoGlobal?.userId).toBeNull();
  });

  it('isole strictement recettes, stock, planning, courses et outbox entre user-a et user-b', async () => {
    await recipes.save({
      id: 'rec-a',
      userId: 'user-a',
      title: 'Recette privée A',
      description: null,
      preparationTimeMinutes: 5,
      cookingTimeMinutes: 5,
      servings: 2,
      difficulty: 'easy',
      instructions: [{ order: 1, instruction: 'Cuire.' }],
      ingredients: [],
      isDraft: false,
    });

    await pantry.save({
      userId: 'user-a',
      ingredientId: 'global-tomate',
      quantity: { state: 'known', value: 5, unit: 'piece' },
      expirationDate: null,
    });

    const planRepoA = new SqlitePlanningRepository(db, 'user-a');
    const planRepoB = new SqlitePlanningRepository(db, 'user-b');
    await planRepoA.savePlan({
      id: 'plan-a',
      userId: 'user-a',
      name: 'Semaine A',
      startDate: '2026-12-28',
      endDate: '2027-01-03',
      createdAt: NOW,
      updatedAt: NOW,
    });
    await planRepoA.saveEntry({
      id: 'entry-a',
      mealPlanId: 'plan-a',
      recipeId: 'rec-a',
      mealDate: '2026-12-28',
      mealType: 'dinner',
      servings: 2,
      createdAt: NOW,
      updatedAt: NOW,
    });

    await shopping.saveMany([
      {
        id: 'shop-a',
        userId: 'user-a',
        ingredientId: 'global-tomate',
        customLabel: null,
        displayName: 'Tomate',
        category: 'produce',
        quantity: 2,
        unit: 'piece',
        isPurchased: false,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);

    const queueA = new SqliteSyncQueue(db, 'user-a');
    const queueB = new SqliteSyncQueue(db, 'user-b');
    await queueA.enqueue({
      entityType: 'recipe',
      entityId: 'rec-a',
      operation: 'create',
      payloadJson: '{}',
      baseUpdatedAt: null,
      clientTimestamp: NOW,
    });

    expect(await recipes.listForUser('user-b')).toHaveLength(0);
    expect(await recipes.getById('user-b', 'rec-a')).toBeNull();
    expect(await pantry.listForUser('user-b')).toHaveLength(0);
    expect(await planRepoB.listPlansForUser('user-b')).toHaveLength(0);
    expect(
      await planRepoB.listEntriesForDateRange('user-b', '2026-12-28', '2027-01-03'),
    ).toHaveLength(0);
    expect(await shopping.listForUser('user-b')).toHaveLength(0);
    expect(await queueB.listPending()).toHaveLength(0);
  });

  it('préserve les modifications locales dirty et conflits lors d’un rafraîchissement serveur', async () => {
    const queue = new SqliteSyncQueue(db, 'user-a');

    // Recette modifiée localement hors ligne
    await recipes.save({
      id: 'rec-dirty',
      userId: 'user-a',
      title: 'Ma version hors ligne',
      description: null,
      preparationTimeMinutes: 10,
      cookingTimeMinutes: 10,
      servings: 2,
      difficulty: 'easy',
      instructions: [{ order: 1, instruction: 'Local.' }],
      ingredients: [],
      isDraft: false,
    });

    await queue.enqueue({
      entityType: 'recipe',
      entityId: 'rec-dirty',
      operation: 'update',
      payloadJson: '{"title":"Ma version hors ligne"}',
      baseUpdatedAt: '2026-12-28T10:00:00.000Z',
      clientTimestamp: '2026-12-28T11:00:00.000Z',
    });

    // Deuxième modification sur la même recette -> fusionnée sans doublon
    await queue.enqueue({
      entityType: 'recipe',
      entityId: 'rec-dirty',
      operation: 'update',
      payloadJson: '{"title":"Ma version hors ligne v2"}',
      baseUpdatedAt: '2026-12-28T11:00:00.000Z',
      clientTimestamp: '2026-12-28T11:05:00.000Z',
    });

    const pending = await queue.listPending();
    expect(pending).toHaveLength(1);
    expect(pending[0]?.baseUpdatedAt).toBe('2026-12-28T10:00:00.000Z');

    // Simulation d'un conflit détecté côté serveur
    await queue.markConflict(pending[0]!.id, 'Modifié sur un autre appareil');
    const dirtyIds = await queue.getDirtyEntityIds('recipe');
    expect(dirtyIds.has('rec-dirty')).toBe(true);

    // Le rafraîchissement depuis le serveur ne doit JAMAIS écraser `rec-dirty`
    await recipes.replaceAllForUser(
      'user-a',
      [
        {
          id: 'rec-dirty',
          userId: 'user-a',
          title: 'Version serveur distante',
          description: null,
          preparationTimeMinutes: 5,
          cookingTimeMinutes: 5,
          servings: 2,
          difficulty: 'easy',
          instructions: [{ order: 1, instruction: 'Serveur.' }],
          ingredients: [],
          imageUrl: null,
          isDraft: false,
          createdAt: NOW,
          updatedAt: '2026-12-28T11:30:00.000Z',
          deletedAt: null,
        },
      ],
      dirtyIds,
    );

    const localAfterRefresh = await recipes.getById('user-a', 'rec-dirty');
    expect(localAfterRefresh?.title).toBe('Ma version hors ligne');
    expect(await queue.listConflicts()).toHaveLength(1);

    // Annulation propre create + delete dans la vraie table sync_outbox
    await queue.enqueue({
      entityType: 'shopping_list_item',
      entityId: 'tmp-1',
      operation: 'create',
      payloadJson: '{}',
      baseUpdatedAt: null,
      clientTimestamp: '2026-12-28T12:00:00.000Z',
    });
    await queue.enqueue({
      entityType: 'shopping_list_item',
      entityId: 'tmp-1',
      operation: 'delete',
      payloadJson: '{}',
      baseUpdatedAt: null,
      clientTimestamp: '2026-12-28T12:01:00.000Z',
    });
    expect(await queue.listPending()).toHaveLength(0);

    // Échec puis remise en file pour reconnexion
    const retryTarget = await queue.enqueue({
      entityType: 'pantry_item',
      entityId: 'p-retry',
      operation: 'update',
      payloadJson: '{}',
      baseUpdatedAt: NOW,
      clientTimestamp: '2026-12-28T12:02:00.000Z',
    });
    await queue.markFailed(retryTarget.id, 'Erreur temporaire');
    expect(await queue.listFailed()).toHaveLength(1);
    await queue.retryFailedEntries();
    expect(await queue.listFailed()).toHaveLength(0);
    expect(await queue.listPending()).toHaveLength(1);
  });
});

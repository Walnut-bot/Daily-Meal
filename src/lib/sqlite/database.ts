import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';

import { LOCAL_SQLITE_SCHEMA_SQL } from './schema';

export type SqlParam = string | number | null;

export interface LocalSqlExecutor {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: readonly SqlParam[]): Promise<void>;
  getFirst<T>(sql: string, params?: readonly SqlParam[]): Promise<T | null>;
  getAll<T>(sql: string, params?: readonly SqlParam[]): Promise<T[]>;
}

const DB_NAME = 'daily-meal.db';

let executorPromise: Promise<LocalSqlExecutor | null> | null = null;

function wrapExpoDatabase(db: SQLite.SQLiteDatabase): LocalSqlExecutor {
  return {
    exec: (sql) => db.execAsync(sql),
    run: async (sql, params = []) => {
      await db.runAsync(sql, [...params]);
    },
    getFirst: <T>(sql: string, params: readonly SqlParam[] = []) =>
      db.getFirstAsync<T>(sql, [...params]),
    getAll: <T>(sql: string, params: readonly SqlParam[] = []) =>
      db.getAllAsync<T>(sql, [...params]),
  };
}

/**
 * Retourne l'exécuteur SQLite local sur iOS/Android, ou `null` sur le web
 * (où l'application reste connectée directement à Supabase sans WASM requis).
 */
export function getLocalDatabase(): Promise<LocalSqlExecutor | null> {
  if (Platform.OS === 'web') {
    return Promise.resolve(null);
  }

  if (!executorPromise) {
    executorPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      const executor = wrapExpoDatabase(db);
      await executor.exec(LOCAL_SQLITE_SCHEMA_SQL);
      return executor;
    })();
  }

  return executorPromise;
}

export async function getSyncMeta(db: LocalSqlExecutor, key: string): Promise<string | null> {
  const row = await db.getFirst<{ value: string }>('SELECT value FROM sync_meta WHERE key = ?', [
    key,
  ]);
  return row?.value ?? null;
}

export async function setSyncMeta(db: LocalSqlExecutor, key: string, value: string): Promise<void> {
  await db.run(
    'INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}

/**
 * Nettoie toutes les données privées en cache local pour un utilisateur donné
 * (appelé lors de la déconnexion ou suppression de compte pour isoler les comptes).
 */
export async function clearUserLocalData(userId: string): Promise<void> {
  const db = await getLocalDatabase();
  if (!db) return;

  await db.run('DELETE FROM ingredients_cache WHERE user_id = ?', [userId]);
  await db.run('DELETE FROM recipes_cache WHERE user_id = ?', [userId]);
  await db.run('DELETE FROM pantry_items_cache WHERE user_id = ?', [userId]);
  await db.run('DELETE FROM meal_plans_cache WHERE user_id = ?', [userId]);
  await db.run('DELETE FROM meal_plan_entries_cache WHERE user_id = ?', [userId]);
  await db.run('DELETE FROM shopping_list_items_cache WHERE user_id = ?', [userId]);
  await db.run('DELETE FROM sync_outbox WHERE user_id = ?', [userId]);
  await db.run('DELETE FROM sync_meta WHERE key = ?', [`last_synced_at:${userId}`]);
}

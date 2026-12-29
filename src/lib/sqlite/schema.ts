export const LOCAL_SQLITE_SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sync_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ingredients_cache (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'other',
  default_unit TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ingredients_cache_norm ON ingredients_cache (normalized_name);
CREATE INDEX IF NOT EXISTS idx_ingredients_cache_user ON ingredients_cache (user_id);

CREATE TABLE IF NOT EXISTS recipes_cache (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  preparation_time INTEGER,
  cooking_time INTEGER,
  servings INTEGER,
  difficulty TEXT,
  instructions_json TEXT NOT NULL,
  ingredients_json TEXT NOT NULL,
  image_url TEXT,
  is_draft INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  sync_state TEXT NOT NULL DEFAULT 'synced'
);

CREATE INDEX IF NOT EXISTS idx_recipes_cache_user ON recipes_cache (user_id, deleted_at, updated_at DESC);

CREATE TABLE IF NOT EXISTS pantry_items_cache (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  ingredient_id TEXT NOT NULL,
  ingredient_name TEXT NOT NULL,
  ingredient_category TEXT NOT NULL,
  quantity_state TEXT NOT NULL,
  quantity REAL,
  unit TEXT,
  expiration_date TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_state TEXT NOT NULL DEFAULT 'synced',
  UNIQUE (user_id, ingredient_id)
);

CREATE INDEX IF NOT EXISTS idx_pantry_cache_user ON pantry_items_cache (user_id);

CREATE TABLE IF NOT EXISTS meal_plans_cache (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_state TEXT NOT NULL DEFAULT 'synced'
);

CREATE INDEX IF NOT EXISTS idx_meal_plans_cache_user ON meal_plans_cache (user_id, start_date DESC);

CREATE TABLE IF NOT EXISTS meal_plan_entries_cache (
  id TEXT PRIMARY KEY,
  meal_plan_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  recipe_id TEXT NOT NULL,
  meal_date TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  servings INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_state TEXT NOT NULL DEFAULT 'synced'
);

CREATE INDEX IF NOT EXISTS idx_meal_entries_cache_user_date
  ON meal_plan_entries_cache (user_id, meal_date);

CREATE TABLE IF NOT EXISTS shopping_list_items_cache (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  ingredient_id TEXT,
  custom_label TEXT,
  display_name TEXT NOT NULL,
  category TEXT NOT NULL,
  quantity REAL,
  unit TEXT,
  is_purchased INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_state TEXT NOT NULL DEFAULT 'synced'
);

CREATE INDEX IF NOT EXISTS idx_shopping_cache_user ON shopping_list_items_cache (user_id, is_purchased);

CREATE TABLE IF NOT EXISTS sync_outbox (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  base_updated_at TEXT,
  client_timestamp TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  error_message TEXT
);

CREATE INDEX IF NOT EXISTS idx_sync_outbox_status_ts ON sync_outbox (status, client_timestamp ASC);
CREATE INDEX IF NOT EXISTS idx_sync_outbox_entity ON sync_outbox (entity_type, entity_id);
`;

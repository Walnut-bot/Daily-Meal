-- ============================================================================
-- Migration 0001 : Schéma relationnel complet, index, triggers et RLS
-- Projet : Mon Frigo, Mes Recettes
-- ============================================================================

-- Schéma privé non exposé par l'API Data (PostgREST) pour les fonctions internes
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Fonction générique de mise à jour automatique de `updated_at`
create or replace function private.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := timezone('utc', now());
  return new;
end;
$$;

-- ============================================================================
-- 1. Table `public.profiles`
-- ============================================================================
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (display_name is null or char_length(btrim(display_name)) between 1 and 100),
  preferences jsonb not null default '{}'::jsonb check (jsonb_typeof(preferences) = 'object'),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger set_profiles_updated_at
  before update on public.profiles
  for each row
  execute function private.set_updated_at();

-- Création automatique du profil lors de l'inscription Supabase Auth
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  raw_name text;
begin
  raw_name := nullif(btrim(coalesce(new.raw_user_meta_data->>'display_name', '')), '');
  if raw_name is not null and char_length(raw_name) > 100 then
    raw_name := left(raw_name, 100);
  end if;

  insert into public.profiles (id, display_name)
  values (new.id, raw_name)
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke execute on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function private.handle_new_user();

-- ============================================================================
-- 2. Table `public.ingredients` (Catalogue global + ingrédients personnels)
-- ============================================================================
create table public.ingredients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  normalized_name text not null check (char_length(btrim(normalized_name)) between 1 and 120),
  category text not null default 'other' check (
    category in (
      'produce',
      'meat_fish',
      'dairy_eggs',
      'grocery',
      'bakery',
      'frozen',
      'condiments_spices',
      'beverages',
      'other'
    )
  ),
  default_unit text check (
    default_unit is null or default_unit in (
      'mg', 'g', 'kg',
      'ml', 'cl', 'dl', 'L',
      'piece',
      'cac', 'cas', 'pincee'
    )
  ),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- Index anti-doublons : unicité globale sur le catalogue officiel + unicité par utilisateur
create unique index ingredients_global_normalized_name_uidx
  on public.ingredients (normalized_name)
  where user_id is null;

create unique index ingredients_user_normalized_name_uidx
  on public.ingredients (user_id, normalized_name)
  where user_id is not null;

create index ingredients_user_id_idx
  on public.ingredients (user_id);

create index ingredients_category_idx
  on public.ingredients (category);

create trigger set_ingredients_updated_at
  before update on public.ingredients
  for each row
  execute function private.set_updated_at();

-- ============================================================================
-- 3. Table `public.ingredient_aliases` (Gestion des synonymes)
-- ============================================================================
create table public.ingredient_aliases (
  id uuid primary key default gen_random_uuid(),
  ingredient_id uuid not null references public.ingredients(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  alias_name text not null check (char_length(btrim(alias_name)) between 1 and 120),
  normalized_alias text not null check (char_length(btrim(normalized_alias)) between 1 and 120),
  created_at timestamptz not null default timezone('utc', now())
);

create unique index ingredient_aliases_global_norm_uidx
  on public.ingredient_aliases (normalized_alias)
  where user_id is null;

create unique index ingredient_aliases_user_norm_uidx
  on public.ingredient_aliases (user_id, normalized_alias)
  where user_id is not null;

create index ingredient_aliases_ingredient_id_idx
  on public.ingredient_aliases (ingredient_id);

create index ingredient_aliases_user_id_idx
  on public.ingredient_aliases (user_id);

-- ============================================================================
-- 4. Table `public.recipes`
-- ============================================================================
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  description text,
  preparation_time integer check (preparation_time is null or preparation_time >= 0),
  cooking_time integer check (cooking_time is null or cooking_time >= 0),
  servings integer check (servings is null or servings > 0),
  difficulty text check (difficulty is null or difficulty in ('easy', 'medium', 'hard')),
  instructions jsonb not null default '[]'::jsonb check (jsonb_typeof(instructions) = 'array'),
  image_url text,
  is_draft boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz,
  constraint recipes_published_completeness_chk check (
    is_draft = true or (
      servings is not null
      and difficulty is not null
      and jsonb_array_length(instructions) > 0
    )
  )
);

create index recipes_user_id_idx
  on public.recipes (user_id);

create index recipes_user_published_active_idx
  on public.recipes (user_id, updated_at desc)
  where is_draft = false and deleted_at is null;

create trigger set_recipes_updated_at
  before update on public.recipes
  for each row
  execute function private.set_updated_at();

-- ============================================================================
-- 5. Table `public.recipe_ingredients`
-- ============================================================================
create table public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete restrict,
  quantity numeric(10, 3) check (quantity is null or quantity > 0),
  unit text check (
    unit is null or unit in (
      'mg', 'g', 'kg',
      'ml', 'cl', 'dl', 'L',
      'piece',
      'cac', 'cas', 'pincee'
    )
  ),
  is_optional boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint recipe_ingredients_unique_per_recipe unique (recipe_id, ingredient_id),
  constraint recipe_ingredients_qty_unit_chk check (
    (quantity is null and unit is null) or (quantity is not null and unit is not null)
  )
);

create index recipe_ingredients_ingredient_id_idx
  on public.recipe_ingredients (ingredient_id);

create trigger set_recipe_ingredients_updated_at
  before update on public.recipe_ingredients
  for each row
  execute function private.set_updated_at();

-- ============================================================================
-- 6. Table `public.pantry_items`
-- ============================================================================
create table public.pantry_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete restrict,
  quantity_state text not null default 'known' check (
    quantity_state in ('known', 'unknown', 'depleted')
  ),
  quantity numeric(10, 3),
  unit text check (
    unit is null or unit in (
      'mg', 'g', 'kg',
      'ml', 'cl', 'dl', 'L',
      'piece',
      'cac', 'cas', 'pincee'
    )
  ),
  expiration_date date,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint pantry_items_unique_user_ingredient unique (user_id, ingredient_id),
  constraint pantry_items_quantity_state_chk check (
    (quantity_state = 'known' and quantity is not null and quantity > 0 and unit is not null)
    or (quantity_state in ('unknown', 'depleted') and quantity is null and unit is null)
  )
);

create index pantry_items_ingredient_id_idx
  on public.pantry_items (ingredient_id);

create index pantry_items_expiring_idx
  on public.pantry_items (user_id, expiration_date)
  where expiration_date is not null and quantity_state <> 'depleted';

create trigger set_pantry_items_updated_at
  before update on public.pantry_items
  for each row
  execute function private.set_updated_at();

-- ============================================================================
-- 7. Table `public.meal_plans`
-- ============================================================================
create table public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  start_date date not null,
  end_date date not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint meal_plans_date_range_chk check (end_date >= start_date)
);

create index meal_plans_user_start_date_idx
  on public.meal_plans (user_id, start_date desc);

create trigger set_meal_plans_updated_at
  before update on public.meal_plans
  for each row
  execute function private.set_updated_at();

-- ============================================================================
-- 8. Table `public.meal_plan_entries`
-- ============================================================================
create table public.meal_plan_entries (
  id uuid primary key default gen_random_uuid(),
  meal_plan_id uuid not null references public.meal_plans(id) on delete cascade,
  recipe_id uuid not null references public.recipes(id) on delete restrict,
  meal_date date not null,
  meal_type text not null check (meal_type in ('lunch', 'dinner')),
  servings integer not null check (servings > 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index meal_plan_entries_plan_date_idx
  on public.meal_plan_entries (meal_plan_id, meal_date);

create index meal_plan_entries_recipe_id_idx
  on public.meal_plan_entries (recipe_id);

create trigger set_meal_plan_entries_updated_at
  before update on public.meal_plan_entries
  for each row
  execute function private.set_updated_at();

-- ============================================================================
-- 9. Table `public.shopping_list_items`
-- ============================================================================
create table public.shopping_list_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  ingredient_id uuid references public.ingredients(id) on delete set null,
  custom_label text check (custom_label is null or char_length(btrim(custom_label)) between 1 and 160),
  quantity numeric(10, 3) check (quantity is null or quantity > 0),
  unit text check (
    unit is null or unit in (
      'mg', 'g', 'kg',
      'ml', 'cl', 'dl', 'L',
      'piece',
      'cac', 'cas', 'pincee'
    )
  ),
  is_purchased boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint shopping_list_items_target_chk check (
    ingredient_id is not null or custom_label is not null
  ),
  constraint shopping_list_items_qty_unit_chk check (
    (quantity is null and unit is null) or (quantity is not null and unit is not null)
  )
);

create index shopping_list_items_user_purchased_idx
  on public.shopping_list_items (user_id, is_purchased);

create index shopping_list_items_ingredient_id_idx
  on public.shopping_list_items (ingredient_id);

create trigger set_shopping_list_items_updated_at
  before update on public.shopping_list_items
  for each row
  execute function private.set_updated_at();

-- ============================================================================
-- 10. Privilèges minimaux (Least Privilege) & Row Level Security (RLS)
-- ============================================================================

-- Activation RLS sur les 9 tables exposées
alter table public.profiles enable row level security;
alter table public.ingredients enable row level security;
alter table public.ingredient_aliases enable row level security;
alter table public.recipes enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.pantry_items enable row level security;
alter table public.meal_plans enable row level security;
alter table public.meal_plan_entries enable row level security;
alter table public.shopping_list_items enable row level security;

-- Révocation complète des droits pour `anon` et réattribution explicite à `authenticated`
revoke all on table
  public.profiles,
  public.ingredients,
  public.ingredient_aliases,
  public.recipes,
  public.recipe_ingredients,
  public.pantry_items,
  public.meal_plans,
  public.meal_plan_entries,
  public.shopping_list_items
from anon, authenticated;

grant select, insert, update, delete on table
  public.profiles,
  public.ingredients,
  public.ingredient_aliases,
  public.recipes,
  public.recipe_ingredients,
  public.pantry_items,
  public.meal_plans,
  public.meal_plan_entries,
  public.shopping_list_items
to authenticated;

-- Politiques `public.profiles`
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "profiles_delete_own"
  on public.profiles for delete
  to authenticated
  using ((select auth.uid()) = id);

-- Politiques `public.ingredients` (lecture global + personnel ; écriture personnel uniquement)
create policy "ingredients_select_global_or_own"
  on public.ingredients for select
  to authenticated
  using (user_id is null or user_id = (select auth.uid()));

create policy "ingredients_insert_own"
  on public.ingredients for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "ingredients_update_own"
  on public.ingredients for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "ingredients_delete_own"
  on public.ingredients for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- Politiques `public.ingredient_aliases`
create policy "ingredient_aliases_select_global_or_own"
  on public.ingredient_aliases for select
  to authenticated
  using (user_id is null or user_id = (select auth.uid()));

create policy "ingredient_aliases_insert_own"
  on public.ingredient_aliases for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.ingredients i
      where i.id = ingredient_id
        and (i.user_id is null or i.user_id = (select auth.uid()))
    )
  );

create policy "ingredient_aliases_update_own"
  on public.ingredient_aliases for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.ingredients i
      where i.id = ingredient_id
        and (i.user_id is null or i.user_id = (select auth.uid()))
    )
  );

create policy "ingredient_aliases_delete_own"
  on public.ingredient_aliases for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- Politiques `public.recipes`
create policy "recipes_select_own"
  on public.recipes for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "recipes_insert_own"
  on public.recipes for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "recipes_update_own"
  on public.recipes for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "recipes_delete_own"
  on public.recipes for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- Politiques `public.recipe_ingredients`
create policy "recipe_ingredients_select_own"
  on public.recipe_ingredients for select
  to authenticated
  using (
    exists (
      select 1 from public.recipes r
      where r.id = recipe_id
        and r.user_id = (select auth.uid())
    )
  );

create policy "recipe_ingredients_insert_own"
  on public.recipe_ingredients for insert
  to authenticated
  with check (
    exists (
      select 1 from public.recipes r
      where r.id = recipe_id
        and r.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.ingredients i
      where i.id = ingredient_id
        and (i.user_id is null or i.user_id = (select auth.uid()))
    )
  );

create policy "recipe_ingredients_update_own"
  on public.recipe_ingredients for update
  to authenticated
  using (
    exists (
      select 1 from public.recipes r
      where r.id = recipe_id
        and r.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.recipes r
      where r.id = recipe_id
        and r.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.ingredients i
      where i.id = ingredient_id
        and (i.user_id is null or i.user_id = (select auth.uid()))
    )
  );

create policy "recipe_ingredients_delete_own"
  on public.recipe_ingredients for delete
  to authenticated
  using (
    exists (
      select 1 from public.recipes r
      where r.id = recipe_id
        and r.user_id = (select auth.uid())
    )
  );

-- Politiques `public.pantry_items`
create policy "pantry_items_select_own"
  on public.pantry_items for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "pantry_items_insert_own"
  on public.pantry_items for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.ingredients i
      where i.id = ingredient_id
        and (i.user_id is null or i.user_id = (select auth.uid()))
    )
  );

create policy "pantry_items_update_own"
  on public.pantry_items for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.ingredients i
      where i.id = ingredient_id
        and (i.user_id is null or i.user_id = (select auth.uid()))
    )
  );

create policy "pantry_items_delete_own"
  on public.pantry_items for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- Politiques `public.meal_plans`
create policy "meal_plans_select_own"
  on public.meal_plans for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "meal_plans_insert_own"
  on public.meal_plans for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "meal_plans_update_own"
  on public.meal_plans for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "meal_plans_delete_own"
  on public.meal_plans for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- Politiques `public.meal_plan_entries`
create policy "meal_plan_entries_select_own"
  on public.meal_plan_entries for select
  to authenticated
  using (
    exists (
      select 1 from public.meal_plans mp
      where mp.id = meal_plan_id
        and mp.user_id = (select auth.uid())
    )
  );

create policy "meal_plan_entries_insert_own"
  on public.meal_plan_entries for insert
  to authenticated
  with check (
    exists (
      select 1 from public.meal_plans mp
      where mp.id = meal_plan_id
        and mp.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.recipes r
      where r.id = recipe_id
        and r.user_id = (select auth.uid())
    )
  );

create policy "meal_plan_entries_update_own"
  on public.meal_plan_entries for update
  to authenticated
  using (
    exists (
      select 1 from public.meal_plans mp
      where mp.id = meal_plan_id
        and mp.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.meal_plans mp
      where mp.id = meal_plan_id
        and mp.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.recipes r
      where r.id = recipe_id
        and r.user_id = (select auth.uid())
    )
  );

create policy "meal_plan_entries_delete_own"
  on public.meal_plan_entries for delete
  to authenticated
  using (
    exists (
      select 1 from public.meal_plans mp
      where mp.id = meal_plan_id
        and mp.user_id = (select auth.uid())
    )
  );

-- Politiques `public.shopping_list_items`
create policy "shopping_list_items_select_own"
  on public.shopping_list_items for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "shopping_list_items_insert_own"
  on public.shopping_list_items for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and (
      ingredient_id is null
      or exists (
        select 1 from public.ingredients i
        where i.id = ingredient_id
          and (i.user_id is null or i.user_id = (select auth.uid()))
      )
    )
  );

create policy "shopping_list_items_update_own"
  on public.shopping_list_items for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (
      ingredient_id is null
      or exists (
        select 1 from public.ingredients i
        where i.id = ingredient_id
          and (i.user_id is null or i.user_id = (select auth.uid()))
      )
    )
  );

create policy "shopping_list_items_delete_own"
  on public.shopping_list_items for delete
  to authenticated
  using (user_id = (select auth.uid()));

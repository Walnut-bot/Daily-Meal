-- Permet la suppression propre d'une recette, d'un ingrédient personnel
-- et la suppression complète d'un compte utilisateur (`DELETE FROM auth.users`)
-- sans conflit d'ordre d'évaluation des clés étrangères.
-- Rappel : les ingrédients globaux (`user_id IS NULL`) restent protégés contre
-- toute suppression par RLS (`ingredients_delete_own`).

alter table public.recipe_ingredients
  drop constraint recipe_ingredients_ingredient_id_fkey,
  add constraint recipe_ingredients_ingredient_id_fkey
    foreign key (ingredient_id) references public.ingredients(id) on delete cascade;

alter table public.pantry_items
  drop constraint pantry_items_ingredient_id_fkey,
  add constraint pantry_items_ingredient_id_fkey
    foreign key (ingredient_id) references public.ingredients(id) on delete cascade;

alter table public.meal_plan_entries
  drop constraint meal_plan_entries_recipe_id_fkey,
  add constraint meal_plan_entries_recipe_id_fkey
    foreign key (recipe_id) references public.recipes(id) on delete cascade;

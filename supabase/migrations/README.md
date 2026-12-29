# Migrations Supabase — Mon Frigo, Mes Recettes

Migrations SQL déployées sur le projet Supabase `mon-frigo-mes-recettes` (`ybodxbjkaoscxhtjtmqp`, région `eu-west-3` Paris) :

1. [`20261228140902_initial_schema_and_rls.sql`](./20261228140902_initial_schema_and_rls.sql) :
   - Schéma `private` (fonctions internes `set_updated_at` et trigger d'inscription `handle_new_user`).
   - 9 tables relationnelles dans `public` : `profiles`, `ingredients`, `ingredient_aliases`, `recipes`, `recipe_ingredients`, `pantry_items`, `meal_plans`, `meal_plan_entries`, `shopping_list_items`.
   - Index sur toutes les clés étrangères, index partiels d'unicité anti-doublons sur `normalized_name` / `normalized_alias`, contraintes métier (`is_draft`, quantités strictement positives, cohérence `quantity_state`).
   - Révocation complète des privilèges `anon` et politiques Row Level Security (RLS) granulaires (`select`, `insert`, `update`, `delete`) pour `authenticated`.
2. [`20261228141125_seed_global_ingredients_catalog.sql`](./20261228141125_seed_global_ingredients_catalog.sql) :
   - Référentiel initial officiel de 53 ingrédients courants (`user_id IS NULL`) et 15 synonymes (`ingredient_aliases`).
3. [`20261228141832_fix_cascade_delete_on_user_owned_refs.sql`](./20261228141832_fix_cascade_delete_on_user_owned_refs.sql) :
   - Harmonisation `ON DELETE CASCADE` sur les références internes possédées par l'utilisateur (`recipe_ingredients.ingredient_id`, `pantry_items.ingredient_id`, `meal_plan_entries.recipe_id`).
4. [`20261228145024_create_private_recipe_images_bucket.sql`](./20261228145024_create_private_recipe_images_bucket.sql) :
   - Création du bucket privé `recipe-images` (max 5 Mo, JPEG/PNG/WebP) et des 4 politiques RLS `storage.objects` isolant chaque utilisateur dans son dossier `<auth.uid()>/*`.
5. [`20261228192609_expand_global_ingredients_catalog_daily_meal.sql`](./20261228192609_expand_global_ingredients_catalog_daily_meal.sql) :
   - Extension majeure du référentiel officiel **Daily-Meal** à **262 ingrédients** et **158 synonymes** (soit 420 appellations culinaires couvrant frigo, congélateur, placards/conserves et réserve).
6. [`20261228195000_ai_scan_rate_limits.sql`](./20261228195000_ai_scan_rate_limits.sql) _(écrite localement, en attente de déploiement sur le projet distant)_ :
   - Table `public.ai_scan_usage` pour appliquer les quotas horaires et quotidiens d'analyse photo IA côté serveur (lecture seule `select_own` pour `authenticated`, écriture réservée à `service_role`, aucune image stockée).

Tests d'isolation et de contraintes : [`../tests/rls_and_constraints_test.sql`](../tests/rls_and_constraints_test.sql).
Stratégie de sauvegarde et restauration : [`../../docs/database-backup-restore.md`](../../docs/database-backup-restore.md).

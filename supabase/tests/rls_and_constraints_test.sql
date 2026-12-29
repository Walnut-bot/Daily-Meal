-- ============================================================================
-- Suite de tests d'intégration PostgreSQL : RLS, isolation multi-locataires,
-- triggers d'authentification / updated_at et contraintes métier.
-- S'exécute intégralement dans une transaction terminée par ROLLBACK afin
-- de ne laisser aucune donnée fictive en base.
-- ============================================================================

begin;

do $$
declare
  v_user_a uuid := '11111111-1111-1111-1111-111111111111';
  v_user_b uuid := '22222222-2222-2222-2222-222222222222';
  v_global_egg_id uuid;
  v_personal_ing_a_id uuid;
  v_draft_recipe_a_id uuid;
  v_pub_recipe_a_id uuid;
  v_pantry_a_id uuid;
  v_plan_a_id uuid;
  v_count integer;
begin
  -- 1. Vérification du référentiel global initial
  select count(*) into v_count from public.ingredients where user_id is null;
  if v_count < 50 then
    raise exception 'TEST FAILED: catalogue global incomplet (% lignes)', v_count;
  end if;

  select id into v_global_egg_id
  from public.ingredients
  where user_id is null and normalized_name = 'oeuf';

  if v_global_egg_id is null then
    raise exception 'TEST FAILED: ingrédient global "oeuf" introuvable';
  end if;

  -- 2. Création de 2 utilisateurs dans auth.users -> vérifie le trigger `on_auth_user_created`
  insert into auth.users (id, email, raw_user_meta_data)
  values
    (v_user_a, 'alice.test@example.com', '{"display_name": "Alice"}'::jsonb),
    (v_user_b, 'bob.test@example.com', '{"display_name": "Bob"}'::jsonb);

  select count(*) into v_count
  from public.profiles
  where id in (v_user_a, v_user_b);

  if v_count <> 2 then
    raise exception 'TEST FAILED: le trigger on_auth_user_created n''a pas créé les 2 profils';
  end if;

  -- 3. Vérification du blocage total du rôle `anon` (42501 insufficient_privilege)
  execute 'set local role anon';

  begin
    perform count(*) from public.recipes;
    raise exception 'TEST FAILED: anon a pu lire public.recipes';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform count(*) from public.ingredients;
    raise exception 'TEST FAILED: anon a pu lire public.ingredients';
  exception
    when insufficient_privilege then null;
  end;

  -- 4. Contexte Utilisateur A (Alice)
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_user_a::text, true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text,
    true
  );

  -- Alice ne voit que son propre profil (pas celui de Bob)
  select count(*) into v_count from public.profiles;
  if v_count <> 1 then
    raise exception 'TEST FAILED: Alice voit % profils au lieu de 1', v_count;
  end if;

  -- Alice ne peut PAS insérer dans le catalogue global (`user_id IS NULL`)
  begin
    insert into public.ingredients (user_id, name, normalized_name, category)
    values (null, 'Pirate Global', 'pirate global', 'other');
    raise exception 'TEST FAILED: Alice a pu polluer le catalogue global';
  exception
    when insufficient_privilege then null;
  end;

  -- Alice crée un ingrédient personnel valide
  insert into public.ingredients (user_id, name, normalized_name, category, default_unit)
  values (v_user_a, 'Piment d''Espelette maison', 'piment d espelette maison', 'condiments_spices', 'g')
  returning id into v_personal_ing_a_id;

  -- Anti-doublon sur `normalized_name` pour le même utilisateur
  begin
    insert into public.ingredients (user_id, name, normalized_name, category)
    values (v_user_a, 'Piment Espelette Maison', 'piment d espelette maison', 'condiments_spices');
    raise exception 'TEST FAILED: doublon d''ingrédient personnel accepté';
  exception
    when unique_violation then null;
  end;

  -- Alice ne peut PAS modifier ni supprimer un ingrédient global
  update public.ingredients set name = 'Altéré' where id = v_global_egg_id;
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'TEST FAILED: Alice a pu modifier un ingrédient global';
  end if;

  -- Alice peut enregistrer un brouillon incomplet (`is_draft = true`)
  insert into public.recipes (user_id, title, is_draft)
  values (v_user_a, 'Brouillon omelette', true)
  returning id into v_draft_recipe_a_id;

  -- Alice NE PEUT PAS publier (`is_draft = false`) une recette sans portions/difficulté/étapes
  begin
    insert into public.recipes (user_id, title, is_draft)
    values (v_user_a, 'Recette invalide publiée', false);
    raise exception 'TEST FAILED: recette publiée incomplète acceptée';
  exception
    when check_violation then null;
  end;

  -- Alice crée une recette publiée complète + ingrédients
  insert into public.recipes (
    user_id, title, servings, difficulty, instructions, is_draft
  )
  values (
    v_user_a,
    'Omelette au piment',
    2,
    'easy',
    '[{"order": 1, "instruction": "Battre les oeufs avec le piment."}]'::jsonb,
    false
  )
  returning id into v_pub_recipe_a_id;

  insert into public.recipe_ingredients (recipe_id, ingredient_id, quantity, unit, is_optional)
  values
    (v_pub_recipe_a_id, v_global_egg_id, 4, 'piece', false),
    (v_pub_recipe_a_id, v_personal_ing_a_id, 2, 'g', true);

  -- Contrainte sur les quantités du stock : rejet d'une quantité négative
  begin
    insert into public.pantry_items (user_id, ingredient_id, quantity_state, quantity, unit)
    values (v_user_a, v_global_egg_id, 'known', -3, 'piece');
    raise exception 'TEST FAILED: quantité négative acceptée dans pantry_items';
  exception
    when check_violation then null;
  end;

  -- Contrainte `quantity_state = 'unknown'` : interdit d'avoir une quantité numérique
  begin
    insert into public.pantry_items (user_id, ingredient_id, quantity_state, quantity, unit)
    values (v_user_a, v_global_egg_id, 'unknown', 4, 'piece');
    raise exception 'TEST FAILED: état unknown incohérent accepté dans pantry_items';
  exception
    when check_violation then null;
  end;

  -- Insertion valide dans le stock, le planning et la liste de courses d'Alice
  insert into public.pantry_items (user_id, ingredient_id, quantity_state, quantity, unit)
  values (v_user_a, v_global_egg_id, 'known', 6, 'piece')
  returning id into v_pantry_a_id;

  insert into public.meal_plans (user_id, name, start_date, end_date)
  values (v_user_a, 'Semaine test', date '2026-12-28', date '2027-01-03')
  returning id into v_plan_a_id;

  insert into public.meal_plan_entries (meal_plan_id, recipe_id, meal_date, meal_type, servings)
  values (v_plan_a_id, v_pub_recipe_a_id, date '2026-12-29', 'dinner', 2);

  insert into public.shopping_list_items (user_id, ingredient_id, quantity, unit)
  values (v_user_a, v_global_egg_id, 12, 'piece');

  -- 5. Contexte Utilisateur B (Bob) — Vérification stricte de l'isolation inter-utilisateurs
  perform set_config('request.jwt.claim.sub', v_user_b::text, true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text,
    true
  );

  -- Bob ne voit AUCUNE donnée privée d'Alice
  select count(*) into v_count from public.ingredients where id = v_personal_ing_a_id;
  if v_count <> 0 then
    raise exception 'TEST FAILED: Bob voit l''ingrédient personnel d''Alice';
  end if;

  select count(*) into v_count from public.recipes;
  if v_count <> 0 then
    raise exception 'TEST FAILED: Bob voit % recettes d''Alice', v_count;
  end if;

  select count(*) into v_count from public.recipe_ingredients;
  if v_count <> 0 then
    raise exception 'TEST FAILED: Bob voit les recipe_ingredients d''Alice';
  end if;

  select count(*) into v_count from public.pantry_items;
  if v_count <> 0 then
    raise exception 'TEST FAILED: Bob voit le stock d''Alice';
  end if;

  select count(*) into v_count from public.meal_plans;
  if v_count <> 0 then
    raise exception 'TEST FAILED: Bob voit les plannings d''Alice';
  end if;

  select count(*) into v_count from public.meal_plan_entries;
  if v_count <> 0 then
    raise exception 'TEST FAILED: Bob voit les repas planifiés d''Alice';
  end if;

  select count(*) into v_count from public.shopping_list_items;
  if v_count <> 0 then
    raise exception 'TEST FAILED: Bob voit la liste de courses d''Alice';
  end if;

  -- Bob ne peut PAS référencer l'ingrédient privé d'Alice dans son propre frigo
  begin
    insert into public.pantry_items (user_id, ingredient_id, quantity_state)
    values (v_user_b, v_personal_ing_a_id, 'unknown');
    raise exception 'TEST FAILED: Bob a pu référencer l''ingrédient privé d''Alice';
  exception
    when insufficient_privilege then null;
  end;

  -- Bob ne peut ni modifier ni supprimer la recette ou le stock d'Alice
  update public.recipes set title = 'Piraté par Bob' where id = v_pub_recipe_a_id;
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'TEST FAILED: Bob a modifié la recette d''Alice';
  end if;

  delete from public.pantry_items where id = v_pantry_a_id;
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'TEST FAILED: Bob a supprimé le stock d''Alice';
  end if;

  -- Retour sur Alice : confirmation que toutes ses données sont intactes
  perform set_config('request.jwt.claim.sub', v_user_a::text, true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text,
    true
  );

  select count(*) into v_count
  from public.recipes
  where id = v_pub_recipe_a_id and title = 'Omelette au piment';

  if v_count <> 1 then
    raise exception 'TEST FAILED: la recette d''Alice n''est plus intacte';
  end if;

  -- 6. Retour superuser pour tester la suppression en cascade du compte d'Alice (RGPD / Phase 4)
  execute 'reset role';
  delete from auth.users where id = v_user_a;

  select count(*) into v_count from public.recipes where user_id = v_user_a;
  if v_count <> 0 then
    raise exception 'TEST FAILED: la suppression de auth.users n''a pas purgé les recettes';
  end if;

  -- Le catalogue global est toujours intact
  select count(*) into v_count from public.ingredients where id = v_global_egg_id;
  if v_count <> 1 then
    raise exception 'TEST FAILED: la suppression d''un compte a impacté le catalogue global';
  end if;
end;
$$;

select 'ALL_RLS_AND_CONSTRAINT_TESTS_PASSED' as test_status;

rollback;

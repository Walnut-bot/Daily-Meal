-- ============================================================================
-- Migration 0002 : Référentiel global officiel d'ingrédients courants & synonymes
-- (`user_id IS NULL` — lecture seule pour tous les utilisateurs authentifiés)
-- ============================================================================

insert into public.ingredients (user_id, name, normalized_name, category, default_unit)
values
  -- Produits laitiers & Œufs
  (null, 'Œuf', 'oeuf', 'dairy_eggs', 'piece'),
  (null, 'Lait', 'lait', 'dairy_eggs', 'ml'),
  (null, 'Beurre', 'beurre', 'dairy_eggs', 'g'),
  (null, 'Crème fraîche', 'creme fraiche', 'dairy_eggs', 'ml'),
  (null, 'Yaourt nature', 'yaourt nature', 'dairy_eggs', 'piece'),
  (null, 'Fromage râpé', 'fromage rape', 'dairy_eggs', 'g'),
  (null, 'Mozzarella', 'mozzarella', 'dairy_eggs', 'g'),
  (null, 'Parmesan', 'parmesan', 'dairy_eggs', 'g'),
  -- Fruits & Légumes
  (null, 'Tomate', 'tomate', 'produce', 'piece'),
  (null, 'Oignon', 'oignon', 'produce', 'piece'),
  (null, 'Ail', 'ail', 'produce', 'piece'),
  (null, 'Pomme de terre', 'pomme de terre', 'produce', 'g'),
  (null, 'Carotte', 'carotte', 'produce', 'piece'),
  (null, 'Courgette', 'courgette', 'produce', 'piece'),
  (null, 'Poivron', 'poivron', 'produce', 'piece'),
  (null, 'Champignon de Paris', 'champignon de pari', 'produce', 'g'),
  (null, 'Salade verte', 'salade verte', 'produce', 'g'),
  (null, 'Épinard', 'epinard', 'produce', 'g'),
  (null, 'Brocoli', 'brocoli', 'produce', 'g'),
  (null, 'Poireau', 'poireau', 'produce', 'piece'),
  (null, 'Citron', 'citron', 'produce', 'piece'),
  (null, 'Pomme', 'pomme', 'produce', 'piece'),
  (null, 'Banane', 'banane', 'produce', 'piece'),
  (null, 'Avocat', 'avocat', 'produce', 'piece'),
  -- Viandes & Poissons
  (null, 'Blanc de poulet', 'blanc de poulet', 'meat_fish', 'g'),
  (null, 'Bœuf haché', 'boeuf hache', 'meat_fish', 'g'),
  (null, 'Lardons', 'lardon', 'meat_fish', 'g'),
  (null, 'Jambon blanc', 'jambon blanc', 'meat_fish', 'g'),
  (null, 'Saumon', 'saumon', 'meat_fish', 'g'),
  (null, 'Thon en boîte', 'thon en boite', 'meat_fish', 'g'),
  -- Épicerie
  (null, 'Riz', 'riz', 'grocery', 'g'),
  (null, 'Pâtes', 'pate', 'grocery', 'g'),
  (null, 'Farine de blé', 'farine de ble', 'grocery', 'g'),
  (null, 'Sucre', 'sucre', 'grocery', 'g'),
  (null, 'Lentilles', 'lentille', 'grocery', 'g'),
  (null, 'Pois chiches', 'pois chiche', 'grocery', 'g'),
  (null, 'Coulis de tomate', 'coulis de tomate', 'grocery', 'ml'),
  (null, 'Lait de coco', 'lait de coco', 'grocery', 'ml'),
  (null, 'Maïs', 'mais', 'grocery', 'g'),
  (null, 'Levure chimique', 'levure chimique', 'grocery', 'g'),
  -- Boulangerie
  (null, 'Pain', 'pain', 'bakery', 'g'),
  (null, 'Pain de mie', 'pain de mie', 'bakery', 'piece'),
  -- Condiments & Épices
  (null, 'Huile d''olive', 'huile d olive', 'condiments_spices', 'ml'),
  (null, 'Huile végétale', 'huile vegetale', 'condiments_spices', 'ml'),
  (null, 'Vinaigre', 'vinaigre', 'condiments_spices', 'ml'),
  (null, 'Moutarde', 'moutarde', 'condiments_spices', 'g'),
  (null, 'Sauce soja', 'sauce soja', 'condiments_spices', 'ml'),
  (null, 'Sel', 'sel', 'condiments_spices', 'pincee'),
  (null, 'Poivre', 'poivre', 'condiments_spices', 'pincee'),
  (null, 'Curry', 'curry', 'condiments_spices', 'cac'),
  (null, 'Herbes de Provence', 'herbe de provence', 'condiments_spices', 'cac'),
  -- Boissons / Liquides de cuisine
  (null, 'Eau', 'eau', 'beverages', 'ml'),
  (null, 'Bouillon de légumes', 'bouillon de legume', 'grocery', 'ml')
on conflict (normalized_name) where user_id is null do nothing;

-- Synonymes courants reliés dynamiquement par `normalized_name` (aucun UUID codé en dur)
with alias_map (target_normalized_name, alias_name, normalized_alias) as (
  values
    ('oeuf', 'Œufs entiers', 'oeuf entier'),
    ('blanc de poulet', 'Poulet', 'poulet'),
    ('blanc de poulet', 'Filet de poulet', 'filet de poulet'),
    ('boeuf hache', 'Steak haché', 'steak hache'),
    ('boeuf hache', 'Viande hachée', 'viande hachee'),
    ('pomme de terre', 'Patate', 'patate'),
    ('creme fraiche', 'Crème liquide', 'creme liquide'),
    ('fromage rape', 'Emmental râpé', 'emmental rape'),
    ('fromage rape', 'Gruyère râpé', 'gruyere rape'),
    ('farine de ble', 'Farine', 'farine'),
    ('champignon de pari', 'Champignon', 'champignon'),
    ('coulis de tomate', 'Sauce tomate', 'sauce tomate'),
    ('thon en boite', 'Thon', 'thon'),
    ('huile vegetale', 'Huile', 'huile'),
    ('huile vegetale', 'Huile de tournesol', 'huile de tournesol')
)
insert into public.ingredient_aliases (ingredient_id, user_id, alias_name, normalized_alias)
select
  i.id,
  null,
  am.alias_name,
  am.normalized_alias
from alias_map am
join public.ingredients i
  on i.normalized_name = am.target_normalized_name
 and i.user_id is null
on conflict (normalized_alias) where user_id is null do nothing;

# Audit Performance & Sécurité — Phase 12 (Daily-Meal)

## 1. Optimisations de performance appliquées

- **Cache asynchrone TanStack Query** ([app/_layout.tsx](../app/_layout.tsx)) :
  - `staleTime` porté à **5 min** (évite les requêtes répétitives lors des changements d'onglets et réutilise les URLs signées Supabase Storage dont le TTL est de 60 min).
  - `gcTime` à **30 min**, `refetchOnWindowFocus: false` et `refetchOnReconnect: false` (`SyncProvider` orchestre déjà la synchronisation au retour au premier plan).
- **Réduction des rendus inutiles** :
  - Composants mémoïsés via `React.memo` : `RecipeCard`, `PantryItemCard`, `RecommendationCard`.
  - Handlers de recherche/filtres stabilisés via `useCallback`.
- **Pagination incrémentale** (« Afficher plus » compatible avec `ScreenContainer` sans imbrication de `VirtualizedList`) :
  - `app/(tabs)/recipes.tsx` : tranches de **20** recettes.
  - `app/(tabs)/pantry.tsx` : tranches de **30** ingrédients.
  - `app/recommendations.tsx` : tranches de **15** recommandations.
- **Optimisation et gestion mémoire des images** ([src/lib/images/image-preparation.ts](../src/lib/images/image-preparation.ts)) :
  - Recettes : redimensionnement `1200 px` max, JPEG `0.78`, EXIF supprimé (`exif: false`).
  - Scan photo IA : `1024 px` / `800 px` max, JPEG compressé strictement `< 2 Mo`, EXIF supprimé.
  - Libération explicite des références natives (`imageRef.release()` et `context.release()`).
- **Stockage local SQLite** ([src/lib/sqlite/database.ts](../src/lib/sqlite/database.ts)) :
  - Mode `WAL` activé et index sur toutes les colonnes de filtrage (`user_id`, `normalized_name`, `meal_date`, `is_purchased`, `status`).

## 2. Vérifications de sécurité effectuées

- **Journaux & secrets** (recherche automatisée sur `src/`, `app/`, `supabase/functions/`) :
  - **0** appel `console.log` / `console.warn` / `console.error` / `console.info` / `console.debug`.
  - Aucune clé privée (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `sb_secret`) ni préfixe `EXPO_PUBLIC_` sensible dans le code mobile. Ces clés sont lues exclusivement côté serveur dans les Edge Functions Deno.
  - `.gitignore` exclut `.env`, `.env.*` (sauf `.env.example`) et `supabase/.temp/`.
- **Isolation & RLS** :
  - RLS activé sur les 10 tables exposées (9 tables métier + `ai_scan_usage`), accès `anon` révoqué, clés étrangères et index en place (vérifié en Phase 2 / Phase 8).
  - Nettoyage des données locales SQLite (`clearUserLocalData`) et du cache `queryClient` lors de la déconnexion et de la suppression de compte.
- **Edge Functions serveur** :
  - `delete-account` ([supabase/functions/delete-account/index.ts](../supabase/functions/delete-account/index.ts)) : vérification JWT stricte via `auth.getUser`, suppression paginée du bucket privé `recipe-images` (boucle par lots de 100 jusqu'à épuisement, puis `auth.admin.deleteUser` en cascade). _À redéployer si vous souhaitez activer cette pagination côté serveur._
  - `analyze-stock-photo` : consentement obligatoire, limite 3 photos / 2 Mo par photo / 4 Mo cumulés, limitation horaire et journalière (`ai_scan_usage`), validation stricte du schéma JSON, aucune image conservée.
- **Validation des entrées** :
  - Schémas Zod côté client (`auth`, `recipe`, `pantry`, `planning`, `shopping`, `stock-scan`, `unit`) + contraintes `CHECK` / `UNIQUE` côté PostgreSQL.
- **Stockage d'images privées** :
  - Bucket `recipe-images` privé (5 Mo max, JPEG/PNG/WebP), politiques RLS limitées au dossier `auth.uid()`, lecture via URLs signées temporaires (TTL 1 h).

## 3. Mesures terrain à réaliser sur appareils réels (non automatisées)

Les tests suivants ne peuvent pas être simulés dans un simple terminal et doivent être effectués sur au moins un smartphone modeste (Android entrée/milieu de gamme ou iPhone plus ancien) :

1. **Démarrage à froid** : mesurer le temps entre l'ouverture de l'app et l'affichage de **Accueil** (objectif : `< 3 s` hors téléchargement Expo Go).
2. **Fluidité du défilement** : ajouter/simuler 50+ recettes et 100+ ingrédients dans **Mon stock**, puis vérifier la fluidité du scroll et le bouton **Afficher plus**.
3. **Connexion lente (3G / réseau bridé)** : vérifier que les écrans affichent les états de chargement, que les photos compressées s'envoient sans timeout, et que la bascule SQLite hors ligne reste réactive.
4. **Suppression de compte** : vérifier sur un compte de test qu'aucun fichier ne reste dans `recipe-images/<userId>/` ni dans `daily-meal.db`.

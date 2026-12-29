# Architecture technique — Daily-Meal

## 1. Reformulation des besoins fonctionnels

**Daily-Meal** est une application mobile Android et iOS centrée sur le savoir-faire culinaire réel de son utilisateur :

1. **Catalogue personnel de recettes** : l'utilisateur enregistre les plats qu'il sait cuisiner (titre, description optionnelle, ingrédients obligatoires ou facultatifs avec quantités et unités, étapes structurées, durée de préparation/cuisson, portions, difficulté, photo optionnelle). Une recette incomplète peut être sauvegardée en **brouillon** (`is_draft = true`).
2. **Référentiel d'ingrédients hybride** : l'autocomplétion s'appuie sur un catalogue global partagé en lecture seule (`user_id IS NULL`), enrichi de synonymes (`ingredient_aliases`) et d'ingrédients personnels créés à la volée par l'utilisateur (`user_id = auth.uid()`), dédupliqués via un nom normalisé (`normalized_name`).
3. **Gestion unifiée du stock (« Mon stock »)** : suivi en un seul endroit simple de tous les ingrédients disponibles à la maison (réfrigérateur, congélateur, placards/armoires et réserve au sol), de leur état de quantité (`known`, `unknown`, `depleted`), de leur unité normalisée et de leur date de péremption éventuelle.
4. **Moteur de recommandation déterministe (hors IA)** : algorithme TypeScript pur comparant le stock aux recettes personnelles **publiées** (`is_draft = false`), avec conversion des unités compatibles de même dimension, classement explicable en 3 catégories (_Prêt à cuisiner_, _Presque prêt_, _À compléter_) et mise en avant des produits proches de la péremption.
5. **Scan photo du stock assisté par IA (post-MVP)** : envoi sécurisé (après information/consentement) d'une photo compressée (frigo, étagère de placard ou provisions) vers une Supabase Edge Function interrogeant l'API Vision d'OpenAI, validation serveur stricte du JSON retourné, rapprochement avec le référentiel et **confirmation humaine obligatoire** avant toute écriture dans le stock.
6. **Planification des repas & liste de courses intelligente (post-MVP)** : calendrier hebdomadaire (déjeuner/dîner), suggestion automatique variée et calcul net des achats en déduisant le stock disponible (unités compatibles converties, unités incompatibles conservées séparément).
7. **Mode hors ligne & synchronisation (post-MVP, préparé dès la Phase 1)** : consultation et édition locale via `expo-sqlite` avec file d'attente de mutations (`sync_outbox`) et résolution explicite des conflits sans écrasement silencieux.

---

## 2. Principales contraintes techniques et invariants métier

1. **Zéro hallucination de recettes** : le moteur de recommandation et le planificateur n'utilisent **que** les recettes enregistrées et publiées (`is_draft = false`) du compte connecté.
2. **Prudence sur l'incertitude** : une quantité inconnue (`state: 'unknown'`) ou une unité incompatible entre stock et recette n'est **jamais** considérée comme suffisante pour classer un plat en Catégorie A (_Prêt à cuisiner_).
3. **Règles de conversion physique strictes** :
   - Conversions automatiques exactes uniquement au sein d'une même dimension convertible : **Masse** (`mg`, `g`, `kg` → pivot `g`) et **Volume** (`ml`, `cl`, `dl`, `L` → pivot `ml`).
   - Comparaison à l'identique uniquement pour l'**Unitaire** (`piece`) et les **Mesures culinaires** (`cac`, `cas`, `pincee`).
   - Interdiction totale de convertir entre dimensions différentes (`g` ↔ `piece`, `g` ↔ `ml`, `cas` ↔ `g`).
4. **Isolation stricte multi-locataires (RLS)** : chaque table Supabase applique Row Level Security via `auth.uid()`. Un utilisateur ne peut ni lire les données privées d'un tiers, ni modifier le catalogue global d'ingrédients.
5. **Confidentialité des clés et des images** : aucune clé privée (`SUPABASE_SERVICE_ROLE_KEY`, `OPENAI_API_KEY`) n'existe dans le bundle mobile ; tous les appels IA transitent par une Edge Function authentifiée avec limitation de débit.
6. **Découplage Domaine / Infrastructure** : `src/domain/` est écrit en TypeScript pur et strict, sans aucun import de React Native, Expo, Supabase ou SQLite.

---

## 3. Architecture recommandée (Ports & Adapters + préparation Local-First)

```text
┌───────────────────────────────────────────────────────────────────┐
│ Présentation : Expo Router (app/) + Composants NativeWind         │
│ Formulaires : React Hook Form + Schémas Zod                       │
└───────────────────────────────┬───────────────────────────────────┘
                                │ Hooks TanStack Query / État UI Zustand
                                ▼
┌───────────────────────────────────────────────────────────────────┐
│ Couche Application / Features (src/features/*)                    │
│ Cas d'utilisation orchestrant les contrats du Domaine             │
└───────────────────────────────┬───────────────────────────────────┘
                                │ Appelle uniquement les interfaces Ports
                                ▼
┌───────────────────────────────────────────────────────────────────┐
│ Couche Domaine Pur (src/domain/*)                                 │
│ - Entités (Recipe, Ingredient, PantryItem, MealPlan, Shopping...) │
│ - Services purs (conversions d'unités, normalisation, reco...)    │
│ - Ports / Interfaces de Repositories & SyncQueuePort              │
└───────────────┬───────────────────────────────┬───────────────────┘
                │ Implémentation V1 (Phases 4-10)│ Implémentation Phase 11
                ▼                               ▼
┌───────────────────────────────┐ ┌─────────────────────────────────┐
│ Adaptateurs Supabase          │ │ Adaptateurs SQLite + Outbox     │
│ (src/lib/supabase/*)          │ │ (src/lib/storage/*)             │
│ Auth, PostgREST (RLS), Edge   │ │ Lecture/écriture locale + sync  │
└───────────────────────────────┘ └─────────────────────────────────┘
```

Pourquoi ce choix dès la Phase 1 ?

- Les écrans et le moteur métier ne dépendent que des **interfaces `Repository`** (`RecipeRepository`, `PantryRepository`, `IngredientRepository`, etc.).
- En Phase 11, l'insertion de `expo-sqlite` et de la file `sync_outbox` s'effectue en remplaçant/composant l'adaptateur d'infrastructure, **sans réécrire un seul écran ni une seule règle métier**.

---

## 4. Structure des dossiers professionnelle

```text
.
├── app/                          # Routes Expo Router (file-based routing)
│   ├── (auth)/                   # Groupe d'authentification (connexion, inscription, reset)
│   │   ├── _layout.tsx
│   │   └── sign-in.tsx
│   ├── (tabs)/                   # Navigation principale à 5 onglets
│   │   ├── _layout.tsx
│   │   ├── index.tsx             # 1. Accueil
│   │   ├── recipes.tsx           # 2. Mes recettes
│   │   ├── pantry.tsx            # 3. Mon stock
│   │   ├── planning.tsx          # 4. Planning
│   │   └── shopping.tsx          # 5. Courses
│   └── _layout.tsx               # Providers globaux (TanStack Query, Thème, StatusBar)
├── src/
│   ├── components/               # Composants UI réutilisables et accessibles
│   ├── domain/                   # Cœur métier pur (0 dépendance framework/réseau)
│   │   ├── entities/             # Recipe, Ingredient, PantryItem, Recommendation, Unit, Sync...
│   │   ├── ports/                # Contrats des Repositories et de la file de synchro
│   │   └── services/             # Algorithmes déterministes (conversions, normalisation, reco)
│   ├── features/                 # Modules verticaux par domaine fonctionnel
│   │   ├── auth/
│   │   ├── pantry/
│   │   ├── planning/
│   │   ├── recipes/
│   │   ├── recommendations/
│   │   └── shopping/
│   ├── lib/                      # Adaptateurs techniques et transverses
│   │   ├── storage/              # Adaptateurs SQLite et gestion de la file outbox (Phase 11)
│   │   ├── supabase/             # Client Supabase sécurisé (SecureStore) et validation env
│   │   └── validation/           # Schémas Zod partagés
│   ├── store/                    # Stores Zustand réservés à l'état UI local (thème, bannières)
│   ├── theme/                    # Palette officielle et tokens sémantiques clair / sombre
│   └── types/                    # Déclarations TypeScript globales (NativeWind)
├── supabase/
│   ├── functions/                # Supabase Edge Functions (analyse photo IA en Phase 8)
│   └── migrations/               # Migrations SQL PostgreSQL + politiques RLS (Phase 2)
├── tests/
│   └── domain/                   # Tests unitaires automatisés (Vitest)
├── docs/
│   ├── adr/                      # Architecture Decision Records
│   └── architecture.md           # Présent document d'architecture
└── PROJECT_SPEC.md               # Cahier des charges de référence
```

---

## 5. Définition des modules métier

| Module              | Entités clés                                      | Contrats / Services                               | Périmètre MVP        |
| ------------------- | ------------------------------------------------- | ------------------------------------------------- | -------------------- |
| **Auth**            | `AuthUser`, `Profile`                             | `AuthRepository`                                  | Oui (Phase 4)        |
| **Ingredients**     | `Ingredient`, `IngredientAlias`                   | `IngredientRepository`, `normalizeIngredientName` | Oui (Phases 2, 5, 6) |
| **Recipes**         | `Recipe`, `RecipeIngredient`, `RecipeStep`        | `RecipeRepository` (gestion `isDraft`)            | Oui (Phase 5)        |
| **Pantry**          | `PantryItem`, `PantryQuantity`, `MeasurementUnit` | `PantryRepository`, `convertQuantity`             | Oui (Phase 6)        |
| **Recommendations** | `RecipeRecommendation`, `IngredientEvaluation`    | Service pur `RecommendationEngine`                | Oui (Phase 7)        |
| **Vision AI**       | DTO structuré d'ingrédients détectés              | Edge Function `analyze-fridge-photo`              | Post-MVP (Phase 8)   |
| **Planning**        | `MealPlan`, `MealPlanEntry`                       | `PlanningRepository`, générateur hebdo            | Post-MVP (Phase 9)   |
| **Shopping**        | `ShoppingListItem`                                | `ShoppingRepository`, agrégateur net              | Post-MVP (Phase 10)  |
| **Offline Sync**    | `SyncOutboxEntry`                                 | `SyncQueuePort`, réconciliateur `updated_at`      | Post-MVP (Phase 11)  |

---

## 6. Dépendances installées et justification

Conformément à la règle _« N'ajoute aucune dépendance sans expliquer son utilité »_ :

### Dépendances d'exécution (`dependencies`)

- `expo` : runtime et outillage mobile multiplateforme Android / iOS.
- `react`, `react-native` : moteur de rendu natif et modèle de composants.
- `expo-router`, `expo-linking`, `expo-constants`, `react-native-screens`, `react-native-safe-area-context` : navigation typée basée sur les fichiers, gestion des écrans natifs et des zones sûres (encoches/barres système).
- `react-native-reanimated` : animations fluides sur le thread UI natif et prérequis pair de l'écosystème Expo Router / NativeWind.
- `expo-status-bar` : adaptation automatique de la barre d'état au thème clair/sombre.
- `@expo/vector-icons` : icônes vectorielles légères pour la barre des 5 onglets.
- `nativewind` : application des classes utilitaires Tailwind CSS sur les composants React Native avec support du mode sombre.
- `@supabase/supabase-js` : communication sécurisée avec Supabase Auth, PostgreSQL (RLS), Storage et Edge Functions.
- `expo-secure-store` : stockage chiffré natif (Keychain iOS / Keystore Android) des jetons de session Supabase Auth.
- `expo-sqlite` : moteur SQLite embarqué pour la persistance locale et la file `sync_outbox` (Phase 11).
- `expo-image-manipulator` : redimensionnement et compression JPEG côté appareil avant upload ou analyse photo IA (maîtrise de la latence et des coûts).
- `expo-image-picker` : sélection d'une photo depuis la galerie ou prise de vue avec l'appareil photo (photos optionnelles de recettes en Phase 5 et scan du réfrigérateur en Phase 8).
- `react-hook-form`, `@hookform/resolvers`, `zod` : gestion performante des formulaires sans re-rendus superflus et validation stricte des schémas côté client/serveur.
- `zustand` : gestion minimaliste de l'état d'interface purement local (préférence de thème clair/sombre, indicateurs UI).
- `@tanstack/react-query` : cache asynchrone, déduplication des requêtes, états de chargement/erreur et invalidation propre au-dessus des `Repositories`.

### Dépendances de développement (`devDependencies`)

- `typescript`, `@types/react` : vérification statique stricte des types.
- `tailwindcss` (v3.4 compatible NativeWind v4) : compilateur de classes utilitaires pour NativeWind.
- `eslint`, `eslint-config-expo` : analyse statique du code selon les règles officielles Expo / React Hooks / TypeScript.
- `prettier` : formatage automatique uniforme du code.
- `vitest` : exécution rapide des tests unitaires TypeScript sur toute la couche Domaine et les schémas de validation.

---

## 7. Risques techniques et mesures d'atténuation

1. **Conflits de configuration Metro / Babel / NativeWind** : configuration verrouillée et vérifiée dès la Phase 1 (`metro.config.js`, `babel.config.js`, `tailwind.config.js`, `global.css`).
2. **Fuite de données inter-utilisateurs ou pollution du référentiel d'ingrédients** : activation systématique de RLS en Phase 2 + modèle hybride `user_id IS NULL` (lecture seule) vs `user_id = auth.uid()` (privé) testé avec deux comptes distincts.
3. **Faux positifs dans les recommandations culinaires** : interdiction par construction de valider une quantité `unknown` ou une unité incompatible, exclusion systématique de `is_draft = true`, et couverture unitaire exhaustive des cas limites.
4. **Refonte coûteuse lors du passage au hors-ligne (Phase 11)** : éliminée grâce aux contrats `Repositories` en place dès la Phase 1 et aux colonnes `updated_at` / `deleted_at` prévues dès la Phase 2.
5. **Coûts et erreurs de reconnaissance photo IA (Phase 8)** : compression locale de l'image, quota serveur dans l'Edge Function, validation Zod de la sortie structurée OpenAI et confirmation humaine obligatoire avant enregistrement.

---

## 8. Critères de validation du MVP (Phases 1 à 7)

Le MVP initial (sans IA) sera déclaré validé uniquement lorsque :

1. Un utilisateur peut créer un compte, se connecter, fermer puis rouvrir l'application en retrouvant sa session chiffrée, et se déconnecter.
2. Les tests RLS prouvent qu'un utilisateur A ne peut accéder ni modifier aucune donnée privée d'un utilisateur B.
3. Un utilisateur peut créer, modifier, rechercher et supprimer une recette complète ainsi qu'enregistrer un brouillon (`is_draft = true`).
4. Un utilisateur peut saisir un nouvel ingrédient personnel sans créer de doublon (grâce à `normalized_name`) ni impacter les autres utilisateurs.
5. Le stock manuel gère les états _quantité connue_, _quantité inconnue_ et _épuisé_, ainsi que les dates de péremption.
6. Le moteur de recommandation convertit exactement les unités compatibles (`1 kg` couvre `250 g`), rejette les unités incompatibles (`g` vs `piece`), ignore les brouillons, classe les recettes en Catégories A / B / C et explique clairement les ingrédients présents, insuffisants ou manquants.
7. Tous les contrôles automatisés (`npm run typecheck`, `npm run lint`, `npm test`) s'exécutent sans erreur.

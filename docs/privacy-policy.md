# Politique de confidentialité — Daily-Meal

**Dernière mise à jour :** 29 décembre 2026  
**Éditeur / Responsable du traitement :** `Daily-Meal`  
**Contact confidentialité :** `assogbamichel437@gmail.com`  
**URL publique pour Google Play / App Store :** `[À RENSEIGNER : URL publique hébergée après activation de GitHub Pages]`

---

## 1. Données collectées

Daily-Meal collecte uniquement les données nécessaires à son fonctionnement :

- **Compte utilisateur :** adresse e-mail, nom d'affichage, identifiant UUID.
- **Données culinaires personnelles :** recettes (titre, description, temps, portions, difficulté, étapes, ingrédients, photo facultative), ingrédients personnels, stock alimentaire, plannings de repas et liste de courses.
- **Compteurs d'usage IA :** date, nombre de photos analysées, modèle utilisé et nombre d'ingrédients détectés (table `ai_scan_usage`, sans aucune image).

## 2. Finalités et base légale

- Fournir l'application mobile (gestion des recettes, du stock, du planning et des courses).
- Assurer la sécurité, la synchronisation hors ligne et la limitation de débit sur la fonction d'analyse photo.
- **Consentement explicite :** aucune image n'est envoyée pour analyse IA sans accord préalable dans l'application.

## 3. Hébergement, sécurité et stockage local

- **Base de données et authentification :** Supabase (région Union européenne `eu-west-3`), avec isolation par compte via Row Level Security (RLS).
- **Photos de recettes :** stockées dans un bucket privé (`recipe-images`) accessible uniquement au propriétaire via URLs signées temporaires (TTL 1 h).
- **Sessions mobiles :** chiffrées via `expo-secure-store`.
- **Mode hors ligne :** base locale SQLite (`daily-meal.db`) sur l'appareil, effacée lors de la déconnexion ou de la suppression du compte.

## 4. Analyse photo par IA (« Scanner mon stock »)

- Les photos sélectionnées sont compressées sur l'appareil (`< 2 Mo`) et envoyées au serveur Supabase Edge Function `analyze-stock-photo`, qui appelle le fournisseur configuré (**Google Gemini API** ou **OpenAI**).
- **Daily-Meal ne conserve aucune photo** dans son stockage ni dans ses journaux.
- **Avertissement offre gratuite Google AI Studio :** si le backend utilise le Free Tier Google AI Studio, Google indique que les contenus transmis peuvent être utilisés pour améliorer ses produits. Évitez de photographier des visages ou des documents personnels. Pour un usage commercial à grande échelle, basculez sur une clé API payante sans entraînement sur les données.

## 5. Permissions demandées

- **Appareil photo & galerie photos :** utilisées uniquement lorsque l'utilisateur souhaite photographier une recette ou scanner ses provisions.
- **Microphone :** non demandé et explicitement bloqué (`android.permission.RECORD_AUDIO` retirée).

## 6. Conservation et suppression des données

Les données sont conservées tant que le compte est actif. L'utilisateur peut supprimer définitivement son compte et toutes ses données associées (profil, recettes, stock, plannings, courses, photos privées et cache local) à tout moment depuis **Mon profil → Supprimer mon compte et mes données**.

## 7. Partage avec des tiers

Daily-Meal ne vend, ne loue et ne partage aucune donnée personnelle à des fins publicitaires ou de suivi inter-applications. Les seuls sous-traitants techniques sont :

- **Supabase** (hébergement PostgreSQL, Auth, Storage, Edge Functions).
- **Google (Gemini API)** ou **OpenAI** uniquement lors d'un scan photo déclenché volontairement par l'utilisateur.

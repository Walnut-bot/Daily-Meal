# Checklist de Publication Android & iOS — Phase 14 (Daily-Meal)

## 1. Éléments déjà préparés dans le dépôt

- [x] **Nom définitif & identifiants de base** (`app.json`) : `Daily-Meal`, slug `daily-meal`, schémas `dailymeal` / `monfrigo`, version `1.0.0`, `bundleIdentifier` / `package` = `app.dailymeal.mobile`.
- [x] **Icône, icône adaptative Android, écran de démarrage et favicon** (`assets/`) :
  - `assets/icon.png` (`1024×1024` PNG)
  - `assets/adaptive-icon.png` (`1024×1024` PNG avec zone de sécurité sur `#17A248`)
  - `assets/splash-icon.png` (`1024×1024` PNG centré sur `#17A248`)
  - `assets/favicon.png` (`48×48` PNG)
- [x] **Permissions minimales** (`app.json`) : caméra et galerie en français uniquement ; `microphonePermission: false` et `blockedPermissions: ["android.permission.RECORD_AUDIO"]` pour éviter toute permission audio inutile.
- [x] **Conformité chiffrement iOS** : `ITSAppUsesNonExemptEncryption: false` (HTTPS/TLS standard uniquement).
- [x] **Politique de confidentialité** : écran intégré [app/privacy.tsx](../app/privacy.tsx) accessible depuis **Inscription** et **Paramètres** (même sans connexion) + document hébergeable [docs/privacy-policy.md](./privacy-policy.md).
- [x] **Gestion globale des erreurs** : `ErrorBoundary` exporté dans [app/\_layout.tsx](../app/_layout.tsx) (écran de secours en français, bouton **Réessayer**, détail technique masqué hors `__DEV__`).
- [x] **Profils de build EAS** : [eas.json](../eas.json) (`development`, `preview` APK interne Android, `production` App Bundle Android / iOS avec `autoIncrement`).

## 2. Actions manuelles obligatoires avant soumission aux stores

1. **Personnaliser les identifiants si nécessaire** dans [app.json](../app.json) :
   - Remplacer `app.dailymeal.mobile` si cet identifiant est déjà pris ou si vous possédez votre propre domaine inversé (ex. `com.votredomaine.dailymeal`).
2. **Héberger la politique de confidentialité** :
   - Compléter les champs `[À RENSEIGNER]` dans [docs/privacy-policy.md](./privacy-policy.md), la publier sur une URL HTTPS publique (ex. GitHub Pages) et renseigner cette URL dans Google Play Console et App Store Connect.
3. **Déployer les Edge Functions à jour sur Supabase** :
   ```powershell
   npx.cmd supabase secrets set GEMINI_API_KEY="AIza..." --project-ref ybodxbjkaoscxhtjtmqp
   npx.cmd supabase functions deploy analyze-stock-photo --no-verify-jwt --project-ref ybodxbjkaoscxhtjtmqp
   npx.cmd supabase functions deploy delete-account --no-verify-jwt --project-ref ybodxbjkaoscxhtjtmqp
   ```
   _(Pour la confidentialité commerciale en production, préférez une clé Gemini liée à un compte de facturation payant ou OpenAI afin que les photos ne puissent pas être utilisées pour améliorer les modèles.)_
4. **Configurer EAS & variables d'environnement de production** (ne jamais commiter `.env`) :
   ```powershell
   npm.cmd install -g eas-cli
   eas login
   eas init
   eas env:create --name EXPO_PUBLIC_SUPABASE_URL --value "https://ybodxbjkaoscxhtjtmqp.supabase.co" --environment production --visibility plaintext
   eas env:create --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value "sb_publishable_..." --environment production --visibility plaintext
   ```
   _(Répéter avec `--environment preview` pour les APK de test interne.)_
5. **Générer les builds de test puis de production** :
   ```powershell
   # APK Android de test interne (installable directement sur téléphone)
   eas build --platform android --profile preview

   # Builds finaux stores (Google Play AAB / App Store IPA — compte Apple Developer requis pour iOS)
   eas build --platform android --profile production
   eas build --platform ios --profile production
   ```
6. **Déclarations obligatoires sur les stores** :
   - **Data Safety (Google Play) / App Privacy (App Store)** : e-mail, contenu utilisateur (recettes/stock/photos), aucun suivi publicitaire, suppression de compte intégrée dans l'application.
   - **URL de suppression de compte web** (exigée par Google Play) : fournir une page simple expliquant la suppression depuis **Mon profil** ou par e-mail support.

## 3. Recette manuelle finale sur appareils réels

- [ ] Installation propre de l'APK `preview` : vérifier icône, écran de démarrage vert `#17A248` sans bordure, mode clair/sombre.
- [ ] Inscription, confirmation e-mail, connexion, déconnexion, réinitialisation mot de passe.
- [ ] CRUD recette (brouillon → publication → photo caméra/galerie → modification → suppression).
- [ ] Mon stock + Scan photo IA avec clé Gemini active (1 photo nette + refus de permission caméra).
- [ ] Recommandations A/B/C + ajustement portions + anti-gaspillage.
- [ ] Planning hebdomadaire + auto-planification + réutilisation + génération liste de courses + transfert confirmé vers Mon stock.
- [ ] Test mode avion : consulter recettes/stock/planning, créer/modifier hors ligne, reconnecter et vérifier l'envoi depuis **Paramètres**.
- [ ] Suppression définitive d'un compte de test : vérifier disparition des données dans Supabase, Storage et SQLite local.

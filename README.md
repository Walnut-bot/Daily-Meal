# Daily-Meal

Application mobile (Android & iOS) de gestion d'un catalogue personnel de recettes, de suivi unifié du stock alimentaire à la maison (frigo, congélateur, placards et réserve) et de recommandation déterministe de repas, avec reconnaissance photo assistée par IA, planification hebdomadaire, liste de courses intelligente et mode hors ligne SQLite.

## État d'avancement (14 / 14 phases implémentées)

- [x] **Phase 1 — Architecture & initialisation du projet** (Expo SDK 58 + TypeScript strict + NativeWind + Ports & Adapters + Vitest + ESLint/Prettier)
- [x] **Phase 2 — Base de données PostgreSQL & RLS Supabase** (Projet `eu-west-3`, 10 tables dont `ai_scan_usage`, 262 ingrédients globaux + 158 synonymes, index partiels anti-doublons, triggers, RLS stricte et tests SQL)
- [x] **Phase 3 — Système de design & composants UI** (Thème clair/sombre temps réel, 5 onglets complets + profil/paramètres/confidentialité)
- [x] **Phase 4 — Authentification Supabase Auth** (Inscription, connexion, déconnexion, reset mot de passe, session SecureStore segmentée, garde de routes et Edge Function `delete-account`)
- [x] **Phase 5 — Catalogue personnel de recettes** (CRUD complet, brouillons vs publication, autocomplétion + création d'ingrédients personnels, photos compressées dans le bucket privé `recipe-images`)
- [x] **Phase 6 — Gestion du stock (Mon stock)** (Ajout/édition/suppression, états connue/inconnue/épuisée, cumul sécurisé d'unités compatibles, alertes péremption)
- [x] **Phase 7 — Moteur de recommandation déterministe** (Catégories A/B/C, conversions compatibles, prudence quantités inconnues/incompatibles, portions dynamiques, anti-gaspillage)
- [x] **Phase 8 — Reconnaissance photographique par IA (« Scanner mon stock »)** (Multi-photos compressées, consentement explicite, Edge Function `analyze-stock-photo` multi-fournisseur Google Gemini Free Tier / OpenAI, quotas serveur, confirmation humaine obligatoire)
- [x] **Phase 9 — Planification des repas** (Grille hebdomadaire, auto-planificateur varié consommant virtuellement le stock, réutilisation d'une semaine précédente)
- [x] **Phase 10 — Liste de courses intelligente** (Agrégation avec conversions pivot, séparation des unités incompatibles, déduction du stock, catégories et transfert confirmé vers Mon stock)
- [x] **Phase 11 — Mode hors ligne (SQLite & `sync_outbox`)** (Adaptateurs SQLite, dépôts hybrides, file FIFO avec fusion anti-doublon, détection de conflits et arbitrage utilisateur dans Paramètres)
- [x] **Phase 12 — Performance et sécurité** (Cache TanStack Query 5 min, `React.memo`, pagination incrémentale, audit 0 log / 0 secret client, suppression Storage paginée — voir [`docs/phase12-performance-security-audit.md`](./docs/phase12-performance-security-audit.md))
- [x] **Phase 13 — Tests automatisés** (20 fichiers Vitest / 94 tests incluant SQLite réel, permissions caméra et sécurité statique — voir [`docs/phase13-test-report.md`](./docs/phase13-test-report.md))
- [x] **Phase 14 — Préparation à la publication Android & iOS** (Icône, adaptative, splash screen, permissions minimales sans micro, `ErrorBoundary`, politique de confidentialité intégrée, `eas.json` et checklist — voir [`docs/phase14-release-checklist.md`](./docs/phase14-release-checklist.md))

## Commandes utiles

```bash
# Lancer le serveur de développement Expo
npm start

# Vérifier le typage TypeScript strict
npm run typecheck

# Analyser le code avec ESLint
npm run lint

# Vérifier le formatage Prettier
npm run format:check

# Exécuter les tests automatisés
npm test
```

## Variables d'environnement

Copiez `.env.example` vers `.env` et renseignez uniquement les clés **publiques** Supabase (ne mettez **jamais** `service_role`, `GEMINI_API_KEY` ou `OPENAI_API_KEY` dans `.env` mobile) :

```env
EXPO_PUBLIC_SUPABASE_URL=https://<votre-projet>.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

## Documentation

- Cahier des charges : [`PROJECT_SPEC.md`](./PROJECT_SPEC.md)
- Architecture technique : [`docs/architecture.md`](./docs/architecture.md)
- Audit performance & sécurité : [`docs/phase12-performance-security-audit.md`](./docs/phase12-performance-security-audit.md)
- Rapport de tests : [`docs/phase13-test-report.md`](./docs/phase13-test-report.md)
- Politique de confidentialité : [`docs/privacy-policy.md`](./docs/privacy-policy.md)
- Checklist de publication stores : [`docs/phase14-release-checklist.md`](./docs/phase14-release-checklist.md)

# ADR 0001 — Architecture Ports & Adapters et préparation Local-First

- **Statut** : Accepté (Phase 1)
- **Contexte** : L'application doit offrir un MVP connecté à Supabase (Phases 4 à 7) tout en accueillant un moteur de recommandation déterministe testable hors réseau et un mode hors ligne SQLite avec gestion des conflits en Phase 11.
- **Décision** :
  1. Isoler toute la logique métier, les entités, la normalisation d'ingrédients et la conversion d'unités dans `src/domain/` sans dépendance externe.
  2. Faire passer tous les accès aux données par des interfaces `Repositories` (`src/domain/ports/`).
  3. Inclure dès le modèle initial les horodatages (`createdAt`, `updatedAt`, `deletedAt`) et le contrat `SyncQueuePort` pour permettre le branchement ultérieur d'un adaptateur SQLite + `sync_outbox` sans réécrire l'interface ni les services métier.
- **Conséquences** :
  - Les composants React Native et hooks de `src/features/` n'importent jamais `@supabase/supabase-js` ni `expo-sqlite` directement.
  - Les services du Domaine sont testables instantanément sous Vitest en pur Node.js.

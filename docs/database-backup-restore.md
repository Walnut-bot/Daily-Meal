# Stratégie de sauvegarde et de restauration — PostgreSQL / Supabase

Conformément aux exigences de la **Phase 2** de [`PROJECT_SPEC.md`](../PROJECT_SPEC.md) :

## 1. Versionnement déterministe du schéma (Infrastructure-as-Code)

- L'intégralité du schéma (`public` et `private`), des contraintes, des index, des triggers, des politiques RLS et du catalogue global d'ingrédients est versionnée dans [`supabase/migrations/`](../supabase/migrations/).
- Toute nouvelle instance Supabase (développement, pré-production, reprise après sinistre) peut reconstruire **à l'identique** la structure et la sécurité de la base en rejouant séquentiellement ces migrations (`supabase db push`).

## 2. Sauvegardes automatisées de la plateforme Supabase

- **Sauvegardes quotidiennes logiques/physiques** : activées automatiquement par Supabase sur les offres Pro (avec rétention glissante de 7 à 30 jours) et option **Point-in-Time Recovery (PITR)** via archivage continu des journaux WAL permettant une restauration à la seconde près.
- **Sur l'offre Free (développement / MVP)** : planifier un export logique régulier via `pg_dump` depuis un runner CI sécurisé (GitHub Actions hebdomadaire/quotidien avec secret chiffré `SUPABASE_DB_URL`).

## 3. Procédure d'export manuel ou automatisé (`pg_dump`)

Exécuter depuis un poste d'administration ou un job CI sécurisé (jamais depuis le client mobile) :

```bash
# 1. Sauvegarde des rôles et configurations globales
supabase db dump --db-url "$SUPABASE_DB_URL" -f backup_roles.sql --role-only

# 2. Sauvegarde du schéma complet
supabase db dump --db-url "$SUPABASE_DB_URL" -f backup_schema.sql

# 3. Sauvegarde des données (schémas auth, public, storage)
supabase db dump --db-url "$SUPABASE_DB_URL" -f backup_data.sql --use-copy --data-only
```

Conservation recommandée : stockage chiffré hors site (AES-256) avec rotation 7 jours quotidiens / 4 semaines hebdomadaires, soumis au RGPD (purge des sauvegardes expirées).

## 4. Procédure de restauration et vérification

1. Provisionner une instance cible saine (`ACTIVE_HEALTHY`).
2. Appliquer le schéma versionné (`supabase db push` ou `psql "$TARGET_DB_URL" -f backup_schema.sql`).
3. Restaurer les données dans une transaction contrôlée (`psql --single-transaction --variable ON_ERROR_STOP=1 --file backup_data.sql "$TARGET_DB_URL"`).
4. Exécuter immédiatement la suite de validation RLS et contraintes ([`supabase/tests/rls_and_constraints_test.sql`](../supabase/tests/rls_and_constraints_test.sql)) ainsi que les vérifications `get_issues` Supabase avant réouverture du trafic client.

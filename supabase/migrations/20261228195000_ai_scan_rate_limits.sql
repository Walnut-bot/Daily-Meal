-- ============================================================================
-- Migration 0006 : Suivi des quotas d'analyse photo IA (maîtrise des coûts)
-- Projet : Daily-Meal
-- ============================================================================
-- Aucune image n'est stockée dans cette table : seules les métadonnées de
-- consommation (utilisateur, nombre de photos, modèle, horodatage) sont
-- enregistrées pour appliquer les limites horaires et quotidiennes côté serveur.

create table public.ai_scan_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  photo_count integer not null check (photo_count between 1 and 5),
  model text not null check (char_length(btrim(model)) between 1 and 80),
  detected_count integer not null default 0 check (detected_count >= 0),
  created_at timestamptz not null default timezone('utc', now())
);

create index ai_scan_usage_user_created_at_idx
  on public.ai_scan_usage (user_id, created_at desc);

alter table public.ai_scan_usage enable row level security;

-- Moindre privilège : les clients ne peuvent ni insérer, ni modifier, ni supprimer
-- leurs compteurs de quota. Seul le backend (Edge Function avec clé secrète) écrit.
revoke all on table public.ai_scan_usage from anon, authenticated;
grant select on table public.ai_scan_usage to authenticated;
grant select, insert, update, delete on table public.ai_scan_usage to service_role;

create policy "ai_scan_usage_select_own"
  on public.ai_scan_usage for select
  to authenticated
  using ((select auth.uid()) = user_id);

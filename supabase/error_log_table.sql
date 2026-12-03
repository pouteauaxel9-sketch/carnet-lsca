-- ═══════════════════════════════════════════════════════════
-- Table error_log — remontée automatique des erreurs JS
-- À exécuter dans l'éditeur SQL de Supabase (une seule fois)
--
-- Projet : lniivditsicgdaelcoed
-- Dashboard → SQL Editor → coller + Run
-- ═══════════════════════════════════════════════════════════

-- 1. Créer la table
create table if not exists public.error_log (
  id          bigint generated always as identity primary key,
  ts          timestamptz not null default now(),
  msg         text not null,
  stack       text,
  url         text,
  user_agent  text,
  device_hint text,
  app_version text,
  source      text default 'error'  -- 'error' | 'unhandledrejection' | 'manual'
);

-- 2. Index sur ts pour tri rapide des plus récentes
create index if not exists error_log_ts_idx on public.error_log (ts desc);

-- 3. Row Level Security
alter table public.error_log enable row level security;

-- 4. Policy : autoriser l'INSERT depuis le client (anon key)
--    PAS de SELECT ouvert (pour éviter qu'un attaquant lise les erreurs)
create policy "error_log insert anon"
  on public.error_log
  for insert
  to anon
  with check (true);

-- 5. Optionnel : auto-purge les erreurs > 30 jours (nettoyage)
--    À activer plus tard via pg_cron si tu veux, pour l'instant garde tout.

-- ═══════════════════════════════════════════════════════════
-- Pour consulter les erreurs :
--   Dashboard → Table Editor → error_log
--   ou SQL :  select * from public.error_log order by ts desc limit 50;
-- ═══════════════════════════════════════════════════════════

-- montecarlo-v1.sql — score sheet of the card game Montecarlo (montecarlo.html).
-- Two accounts only: RLS lets exactly these two uids read, add and change games.
-- Nobody can hard-delete: the page sets `deleted`, so a wrong tap can be undone here.
-- Old games were imported by hand, NOT from this public repo (they hold family names).
-- Idempotent. Run: supabase db query --linked -f scripts/montecarlo-v1.sql

create table if not exists public.montecarlo_games (
  id uuid primary key default gen_random_uuid(),
  played_at timestamptz,
  players text[] not null
    check (cardinality(players) between 3 and 6),
  scores jsonb not null default '{}'::jsonb
    check (jsonb_typeof(scores) = 'object' and pg_column_size(scores) < 4000),
  note text check (char_length(note) <= 300),
  rev integer not null default 0,
  deleted boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.montecarlo_games enable row level security;
revoke all on public.montecarlo_games from anon, authenticated;
grant select, insert, update on public.montecarlo_games to authenticated;

drop policy if exists montecarlo_two on public.montecarlo_games;
create policy montecarlo_two on public.montecarlo_games
  for all to authenticated
  using ((select auth.uid()) in (
    'a40ba59a-3460-4ef2-a8e8-3db0c91eac66'::uuid,
    '5761a2c5-d0fe-48b2-8f75-04bebcff641e'::uuid))
  with check ((select auth.uid()) in (
    'a40ba59a-3460-4ef2-a8e8-3db0c91eac66'::uuid,
    '5761a2c5-d0fe-48b2-8f75-04bebcff641e'::uuid));

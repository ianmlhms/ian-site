-- =============================================
-- Dagesstreck: the board of the day. NOT RUN YET (the board is off in pb/dagesstreck/board.js). Additive only and idempotent.
-- To switch on:  1. supabase db query --linked -f scripts/dagesstreck-v1.sql
--                2. node scripts/dagesstreck/days.mjs 2027-02-01 120 > /tmp/days.sql   and run that file too (the floor of each day)
--                3. add dagesstreck_submit and dagesstreck_board to the three lists in pixelbreak-records.js, like ski_daily_*
--                4. BOARD_ON = true in pb/dagesstreck/board.js, python3 scripts/game_importmap.py
--
-- What the server checks: signed in and no Kart account; the day is today in Luxembourg (or yesterday in the first ten minutes); the
-- generation of the track is the one of that day; the time is not under the floor (80 % of the gold driver) and not over five minutes;
-- there is one split for each gate, rising, the last one is the time; and the log of the key presses is as long as the time says.
-- The log is kept: scripts/dagesstreck/verify.mjs drives it again and finds every time that is not true.
-- =============================================
create table if not exists public.dagesstreck_days (
  day date primary key, gen smallint not null, gates smallint not null check (gates between 1 and 20), floor_ms integer not null check (floor_ms > 10000)
);
create table if not exists public.dagesstreck_scores (
  day date not null references public.dagesstreck_days(day) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  value integer not null check (value between 10000 and 300000),
  log text not null check (length(log) between 6 and 8000),
  updated_at timestamptz not null default now(),
  primary key (day, user_id)
);
alter table public.dagesstreck_days enable row level security;
alter table public.dagesstreck_scores enable row level security;
revoke all on table public.dagesstreck_days, public.dagesstreck_scores from public, anon, authenticated;
create index if not exists dagesstreck_scores_board on public.dagesstreck_scores (day, value, updated_at);

-- The steps (1/120 s) in a packed log: two digits for the keys, then the count, 5 bits a digit, the 6th bit says "one more". -1: not a log.
create or replace function public.dagesstreck_steps(p_log text) returns integer language plpgsql immutable set search_path = public as $$
declare
  digits constant text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  i integer := 1; n integer; shift integer; d integer; total integer := 0;
begin
  if p_log !~ '^[A-Za-z0-9_-]+$' then return -1; end if;
  while i <= length(p_log) loop
    i := i + 2; n := 0; shift := 0;
    loop
      if i > length(p_log) or shift > 20 then return -1; end if;
      d := strpos(digits, substr(p_log, i, 1)) - 1; i := i + 1;
      n := n + ((d & 31) << shift); shift := shift + 5;
      exit when (d & 32) = 0;
    end loop;
    if n < 1 then return -1; end if;
    total := total + n;
    if total > 36001 then return -1; end if;
  end loop;
  return total;
end $$;
revoke all on function public.dagesstreck_steps(text) from public, anon, authenticated;

create or replace function public.dagesstreck_submit(p_day date, p_gen integer, p_value integer, p_splits integer[], p_log text)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid(); today date := public.lux_today(); local_now timestamp := now() at time zone 'Europe/Luxembourg';
  d public.dagesstreck_days; steps integer; affected integer; k integer;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  perform public.assert_not_kart();
  if p_day is null or p_value is null or p_splits is null or p_log is null or length(p_log) > 8000 then return false; end if;
  if not (p_day = today or (p_day = today - 1 and local_now::time < time '00:10')) then return false; end if;
  select * into d from public.dagesstreck_days where day = p_day;
  if not found or d.gen is distinct from p_gen or p_value < d.floor_ms or p_value > 300000 then return false; end if;
  if array_ndims(p_splits) <> 1 or cardinality(p_splits) <> d.gates or array_position(p_splits, null) is not null or p_splits[d.gates] <> p_value or p_splits[1] < 500 then return false; end if;
  for k in 2..d.gates loop if p_splits[k] <= p_splits[k - 1] then return false; end if; end loop;
  steps := public.dagesstreck_steps(p_log);
  if steps < 0 or abs(steps * 1000.0 / 120 - p_value) > 20 then return false; end if;
  insert into public.dagesstreck_scores(day, user_id, value, log, updated_at) values (p_day, uid, p_value, p_log, now())
  on conflict (day, user_id) do update set value = excluded.value, log = excluded.log, updated_at = now() where excluded.value < dagesstreck_scores.value;
  get diagnostics affected = row_count;
  return affected > 0;
end $$;
revoke all on function public.dagesstreck_submit(date, integer, integer, integer[], text) from public, anon;
grant execute on function public.dagesstreck_submit(date, integer, integer, integer[], text) to authenticated;

-- The ten best of a day and the caller's own row; `total` = how many finished.
create or replace function public.dagesstreck_board(p_day date default null)
returns table(rank integer, username text, value integer, is_self boolean, total integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  perform public.assert_not_kart();
  return query
    with ranked as (
      select s.user_id, s.value, (row_number() over (order by s.value, s.updated_at, s.user_id))::integer as place, (count(*) over ())::integer as n
        from public.dagesstreck_scores s where s.day = coalesce(p_day, public.lux_today())
    )
    select r.place, coalesce(p.username, '?'), r.value, r.user_id = auth.uid(), r.n from ranked r left join public.profiles p on p.id = r.user_id
     where r.place <= 10 or r.user_id = auth.uid() order by r.place;
end $$;
revoke all on function public.dagesstreck_board(date) from public, anon;
grant execute on function public.dagesstreck_board(date) to authenticated;

do $$ begin
  perform cron.schedule('dagesstreck-purge', '33 3 * * *', 'delete from public.dagesstreck_scores where day < public.lux_today() - 14');
exception when others then raise notice 'pg_cron job dagesstreck-purge not scheduled: %', sqlerrm; end $$;

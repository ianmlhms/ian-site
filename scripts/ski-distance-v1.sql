-- =============================================
-- Ski Alpen: the «Wäitste Skifuerer» board (28 Nov 2026): total DISTANCE skied per player. ADDITIVE ONLY: one new table, two new
-- functions. Idempotent. Run from /Users/Ian/work/ian-site:   supabase db query --linked -f scripts/ski-distance-v1.sql
--
-- Why not the scores table: scores are per game id with a trigger (ski_board_floors) that only lets listed boards in and has a
-- floor / ceiling per board; a monotonic lifetime total with a growth-rate guard does not fit that, so it gets its own tiny table
-- like the Dagesfuerderung board (ski_daily_scores): ONE row per signed-in player, no history, nothing to purge.
--
--   ski_distance(user_id pk, by_resort jsonb {resort: metres}, total_m, day, day_m, updated_at)
--
-- Guards (server side; the anti-cheat score catcher stays off, these guards stay):
--   * signed in, not a Kart account; guests never reach it (the game keeps their distance local);
--   * the client sends its per-resort metres (p_by); the per-resort values, and so the total, can only GROW: a lower value is ignored;
--   * at most one accepted submit per 60 s (a faster one returns the stored state unchanged);
--   * growth per submit <= 150 km/h of WALL time since the last accepted submit (41.7 m/s; the fastest skier is 33 m/s) plus 2 km of
--     slack, <= 300 km per Luxembourg day, and a player's very first submit may bring at most 100 km (distance skied before the board
--     existed, or as a guest). More than that is CLAMPED, not rejected: the excess is cut off (spread over the resorts in proportion), so
--     an honest backlog (a guest who skied 400 km, then signed in) catches up over a few days while a forged 1e9 gains only the allowance;
--   * a resort key is [a-z0-9]{2,16}, at most 16 resorts, each value 0..100,000,000 m (100,000 km), integers only (else an error).
-- Board: top 20 + the caller's row; usernames come from public.profiles like every other board. The board is public to read.
-- =============================================

create table if not exists public.ski_distance (
  user_id uuid primary key references auth.users(id) on delete cascade,
  by_resort jsonb not null default '{}'::jsonb,
  total_m bigint not null default 0 check (total_m >= 0),
  day date not null default current_date,
  day_m bigint not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.ski_distance enable row level security;
revoke all on table public.ski_distance from public, anon, authenticated;
create index if not exists ski_distance_total on public.ski_distance (total_m desc, updated_at);

-- ---------- submit ----------
-- p_by = { "<resort>": metres skied there (lifetime) }. Returns { total_m, by_resort, accepted_m, clamped } of the stored row.
create or replace function public.ski_distance_submit(p_by jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := public.lux_today();
  old public.ski_distance%rowtype;
  have boolean;
  k text; v numeric;
  cur jsonb; want jsonb := '{}'::jsonb;
  want_growth bigint := 0; allowed bigint; day_left bigint; secs numeric;
  growth bigint; scale numeric; res jsonb; new_total bigint := 0; gained bigint := 0; g bigint; n integer := 0;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  perform public.assert_not_kart();
  if p_by is null or jsonb_typeof(p_by) <> 'object' then raise exception 'bad input' using errcode = '22023'; end if;
  select * into old from public.ski_distance where user_id = uid for update;
  have := found;
  if not have then old.by_resort := '{}'::jsonb; old.total_m := 0; old.day := today; old.day_m := 0; old.updated_at := now() - interval '1 day'; end if;
  cur := old.by_resort;
  -- validate every key and value (integers, in range), keep only growth per resort
  for k, v in select e.key, case when jsonb_typeof(e.value) = 'number' then (e.value #>> '{}')::numeric end from jsonb_each(p_by) e loop
    n := n + 1;
    if n > 16 or k !~ '^[a-z0-9]{2,16}$' or v is null or v < 0 or v > 100000000 or v <> trunc(v) then raise exception 'bad input' using errcode = '22023'; end if;
    if v > coalesce((cur ->> k)::numeric, 0) then
      want := want || jsonb_build_object(k, v);
      want_growth := want_growth + (v - coalesce((cur ->> k)::numeric, 0))::bigint;
    end if;
  end loop;
  if want_growth = 0 then
    return jsonb_build_object('total_m', old.total_m, 'by_resort', cur, 'accepted_m', 0, 'clamped', false);
  end if;
  secs := extract(epoch from (now() - old.updated_at));
  if have and secs < 60 then
    return jsonb_build_object('total_m', old.total_m, 'by_resort', cur, 'accepted_m', 0, 'clamped', false, 'too_soon', true);
  end if;
  -- the allowance: wall time x 41.7 m/s (+ 2 km slack), at most 6 h counted, <= 300 km per Luxembourg day, a first submit <= 100 km
  allowed := case when have then (least(secs, 21600) * 41.7)::bigint + 2000 else 100000 end;
  day_left := 300000 - case when old.day = today then old.day_m else 0 end;
  allowed := greatest(0, least(allowed, day_left));
  growth := least(want_growth, allowed);
  scale := growth::numeric / want_growth;
  res := cur;
  for k, v in select e.key, (e.value #>> '{}')::numeric from jsonb_each(want) e loop
    g := floor((v - coalesce((cur ->> k)::numeric, 0)) * scale)::bigint;
    res := res || jsonb_build_object(k, coalesce((cur ->> k)::bigint, 0) + g);
    gained := gained + g;
  end loop;
  select coalesce(sum((e.value #>> '{}')::bigint), 0) into new_total from jsonb_each(res) e;
  insert into public.ski_distance(user_id, by_resort, total_m, day, day_m, updated_at)
  values (uid, res, new_total, today, gained + case when have and old.day = today then old.day_m else 0 end, now())
  on conflict (user_id) do update set by_resort = excluded.by_resort, total_m = excluded.total_m, day = excluded.day,
    day_m = excluded.day_m, updated_at = now();
  return jsonb_build_object('total_m', new_total, 'by_resort', res, 'accepted_m', gained, 'clamped', growth < want_growth);
end $$;
revoke all on function public.ski_distance_submit(jsonb) from public, anon;
grant execute on function public.ski_distance_submit(jsonb) to authenticated;

-- ---------- board ----------
-- p_resort null = the total over all resorts, else that resort's metres. Top 20 + the caller's own row (when signed in);
-- `total` = players on the board.
create or replace function public.ski_distance_board(p_resort text default null)
returns table(rank integer, username text, metres bigint, is_self boolean, total integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if p_resort is not null and p_resort !~ '^[a-z0-9]{2,16}$' then return; end if;
  return query
    with ranked as (
      select d.user_id,
             case when p_resort is null then d.total_m else coalesce((d.by_resort ->> p_resort)::bigint, 0) end as m,
             d.updated_at
        from public.ski_distance d
    ), pos as (
      select r.user_id, r.m, (row_number() over (order by r.m desc, r.updated_at, r.user_id))::integer as position,
             (count(*) over ())::integer as n
        from ranked r where r.m > 0
    )
    select p.position, coalesce(pr.username, '?'), p.m, p.user_id is not distinct from auth.uid(), p.n
      from pos p left join public.profiles pr on pr.id = p.user_id
     where p.position <= 20 or p.user_id is not distinct from auth.uid()
     order by p.position;
end $$;
revoke all on function public.ski_distance_board(text) from public;
grant execute on function public.ski_distance_board(text) to anon, authenticated;

select (select count(*) from pg_proc where proname in ('ski_distance_submit', 'ski_distance_board')) as functions;

-- =============================================================
-- wou-v1.sql   Wou ass dat? (the Luxembourg location game, pb/wou.html)   -- APPLIED 5 Dec 2026 (re-run after each change that day; verified with scripts/wou/live_check.mjs)
-- Run from /Users/Ian/work/ian-site:   supabase db query --linked -f scripts/wou-v1.sql
-- ADDITIVE ONLY: new tables, new functions, one new trigger on public.scores that only looks at game ids "wou" / "wou-*",
-- one cron job. Idempotent (safe to re-run).
--
-- Anti-cheat design (see pb/wou/HANDOFF.md):
-- * The curated locations (Panoramax image ids + coordinates) live ONLY in public.wou_locations: RLS on, no policy, no
--   grants. The repo is public, so the list is never a file in it (scripts/wou/curate.py writes it to a private folder).
-- * The client never gets an image id, a Panoramax URL or a coordinate during a round. wou_round() hands out an opaque
--   token: AES-256-CBC + HMAC-SHA256 (keys in Supabase Vault, the same keys as a Worker secret) over {image, collection,
--   instance, origin, flags, expiry}. The Worker cloudflare/wou-img decrypts it, fetches the picture from Panoramax,
--   strips EXIF/XMP (GPS!) and returns the bytes; for Move mode it also returns tokens for the neighbouring frames.
-- * Scores are computed here (haversine distance, 5000 * exp(-d / 16.5 km), full marks within 50 m), never sent by the
--   client. The arcade boards (public.scores, game ids wou / wou-nomove / wou-nmpz) are written by wou_guess() only:
--   the trigger wou_scores_server_only drops every row the API roles try to write for those ids.
-- * Rounds are handed out one at a time; a guess needs >= 1.5 s, a timer game is checked server-side (+4 s slack);
--   rate limits on wou_start (per player and a global cap for guests); one daily attempt per account (and per guest id).
--
-- Vault secrets (created once by hand, NOT in this file):
--   wou_token_key  64 hex chars (AES-256 key)      wou_mac_key  64 hex chars (HMAC key)      wou_daily_seed  any long random text
-- =============================================================

-- ---------- tables ----------
create table if not exists public.wou_locations (
  id serial primary key,
  image_id uuid not null unique,
  collection_id uuid not null,
  instance text not null check (instance ~ '^https://[a-z0-9.-]+$'),
  lat double precision not null check (lat between 49.4 and 50.25),
  lon double precision not null check (lon between 5.7 and 6.6),
  heading integer not null default 0,
  is360 boolean not null default true,
  can_move boolean not null default true,
  commune text not null,
  region text not null check (region in ('stad', 'minett', 'eislek', 'mellerdall', 'musel', 'guttland')),
  author text,
  license text not null default 'CC-BY-SA-4.0',
  captured_at timestamptz,
  active boolean not null default true,
  added_at timestamptz not null default now()
);
alter table public.wou_locations enable row level security;
revoke all on table public.wou_locations from public, anon, authenticated;
revoke all on sequence public.wou_locations_id_seq from public, anon, authenticated;

create table if not exists public.wou_games (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  anon_id uuid,
  mode text not null check (mode in ('move', 'nomove', 'nmpz')),
  timer_s integer check (timer_s is null or timer_s in (30, 60, 120, 180)),
  daily date,
  location_ids integer[] not null,
  total integer not null default 0,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  check (user_id is not null or anon_id is not null)
);
alter table public.wou_games enable row level security;
revoke all on table public.wou_games from public, anon, authenticated;
create unique index if not exists wou_games_daily_user on public.wou_games (daily, user_id) where daily is not null and user_id is not null;
create unique index if not exists wou_games_daily_anon on public.wou_games (daily, anon_id) where daily is not null and user_id is null;
create index if not exists wou_games_user_recent on public.wou_games (user_id, created_at desc) where user_id is not null;
create index if not exists wou_games_anon_recent on public.wou_games (anon_id, created_at desc) where user_id is null;
create index if not exists wou_games_daily_board on public.wou_games (daily, total desc) where daily is not null and finished_at is not null and user_id is not null;
create index if not exists wou_games_created on public.wou_games (created_at);

create table if not exists public.wou_rounds (
  game_id uuid not null references public.wou_games(id) on delete cascade,
  n smallint not null check (n between 1 and 5),
  location_id integer not null references public.wou_locations(id),
  started_at timestamptz not null default now(),
  guessed_at timestamptz,
  guess_lat double precision,
  guess_lon double precision,
  distance_m integer,
  score integer,
  primary key (game_id, n)
);
alter table public.wou_rounds enable row level security;
revoke all on table public.wou_rounds from public, anon, authenticated;

-- the five locations of a day, fixed the first time somebody asks (a later change of the list does not change a past day)
create table if not exists public.wou_daily (
  day date primary key,
  location_ids integer[] not null,
  created_at timestamptz not null default now()
);
alter table public.wou_daily enable row level security;
revoke all on table public.wou_daily from public, anon, authenticated;

-- ---------- helpers (internal: no grants to the API roles) ----------
create or replace function public.wou_secret(p_name text)
returns text language plpgsql stable security definer set search_path = public as $$
declare v text;
begin
  select decrypted_secret into v from vault.decrypted_secrets where name = p_name;
  if v is null then raise exception 'vault secret % is missing', p_name; end if;
  return v;
end $$;
revoke all on function public.wou_secret(text) from public, anon, authenticated;

create or replace function public.wou_haversine_m(lat1 double precision, lon1 double precision, lat2 double precision, lon2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371008.8 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2), 2)))
$$;

-- 5000 within 50 m, then 5000 * exp(-d / 16.5 km): 1 km 4706, 5 km 3693, 20 km 1488, 50 km 241 (Luxembourg is ~82 x 57 km)
create or replace function public.wou_points(p_distance_m double precision)
returns integer language sql immutable as $$
  select case when p_distance_m is null then 0
              when p_distance_m <= 50 then 5000
              else greatest(0, round(5000 * exp(-p_distance_m / 16500.0)))::integer end
$$;

-- An opaque round token: base64url( iv(16) | AES-256-CBC(json) | HMAC-SHA256(iv|ct)[0:16] ). Only the Worker can read it.
create or replace function public.wou_token(p_loc public.wou_locations, p_mode text)
returns text language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  k bytea := decode(public.wou_secret('wou_token_key'), 'hex');
  m bytea := decode(public.wou_secret('wou_mac_key'), 'hex');
  iv bytea := extensions.gen_random_bytes(16);
  payload text;
  ct bytea;
  tag bytea;
begin
  payload := json_build_object(
    'i', p_loc.image_id, 'c', p_loc.collection_id, 'h', p_loc.instance,
    'a', round(p_loc.lat::numeric, 6), 'o', round(p_loc.lon::numeric, 6),
    'm', case when p_mode = 'move' and p_loc.can_move then 1 else 0 end,
    'p', p_loc.is360::int,
    'e', floor(extract(epoch from now() + interval '3 hours'))::bigint)::text;
  ct := extensions.encrypt_iv(convert_to(payload, 'utf8'), k, iv, 'aes-cbc/pad:pkcs');
  tag := substring(extensions.hmac(iv || ct, m, 'sha256') from 1 for 16);
  return translate(rtrim(replace(encode(iv || ct || tag, 'base64'), E'\n', ''), '='), '+/', '-_');
end $$;
revoke all on function public.wou_token(public.wou_locations, text) from public, anon, authenticated;

-- the caller's game, or an exception (signed in: his own; guest: the guest id must match and the game must be a guest game)
create or replace function public.wou_own_game(p_game uuid, p_anon uuid)
returns public.wou_games language plpgsql stable security definer set search_path = public as $$
declare g public.wou_games;
begin
  select * into g from public.wou_games where id = p_game;
  if not found then raise exception 'no such game' using errcode = 'P0002'; end if;
  if auth.uid() is not null then
    if g.user_id is distinct from auth.uid() then raise exception 'not your game' using errcode = '42501'; end if;
  elsif g.user_id is not null or p_anon is null or g.anon_id is distinct from p_anon then
    raise exception 'not your game' using errcode = '42501';
  end if;
  return g;
end $$;
revoke all on function public.wou_own_game(uuid, uuid) from public, anon, authenticated;

-- today's five (360 pictures only; not used as a daily in the last 25 days; five different regions where possible)
create or replace function public.wou_daily_set(p_day date)
returns integer[] language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  ids integer[];
  seed text := public.wou_secret('wou_daily_seed');
begin
  select location_ids into ids from public.wou_daily where day = p_day;
  if found then return ids; end if;
  with recent as (
    select unnest(location_ids) as id from public.wou_daily where day between p_day - 25 and p_day - 1
  ), pool as (
    select l.id, l.region, extensions.digest(seed || ':' || p_day::text || ':' || l.id::text, 'sha256') as h
      from public.wou_locations l
     where l.active and l.is360 and l.id not in (select id from recent)
  ), ranked as (
    select id, h, row_number() over (partition by region order by h) as rn from pool
  )
  select array_agg(id order by rn, h) into ids
    from (select id, rn, h from ranked order by rn, h limit 5) s;
  if ids is null or cardinality(ids) < 5 then
    -- a small pool: allow repeats rather than no daily at all
    select array_agg(id order by h) into ids from (
      select l.id, extensions.digest(seed || ':' || p_day::text || ':' || l.id::text, 'sha256') as h
        from public.wou_locations l where l.active and l.is360 order by 2 limit 5) s;
  end if;
  if ids is null or cardinality(ids) < 5 then raise exception 'not enough locations for the daily'; end if;
  insert into public.wou_daily(day, location_ids) values (p_day, ids) on conflict (day) do nothing;
  select location_ids into ids from public.wou_daily where day = p_day;
  return ids;
end $$;
revoke all on function public.wou_daily_set(date) from public, anon, authenticated;

-- ---------- API ----------
-- Start a game. p_mode: move | nomove | nmpz; p_timer: null | 30 | 60 | 120 | 180; p_daily: today's challenge (Move, no
-- timer, the same five places for everyone); p_anon: the guest id (a random uuid the browser keeps) when signed out.
-- A daily that was started and not finished is resumed (a reload does not give a second look); a finished one -> 'daily-done'.
create or replace function public.wou_start(p_mode text default 'move', p_timer integer default null, p_daily boolean default false, p_anon uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := public.lux_today();
  g public.wou_games;
  ids integer[];
  daily_ids integer[];
  n_min integer;
  n_hour integer;
begin
  if uid is not null then perform public.assert_not_kart(); end if;
  if uid is null and p_anon is null then raise exception 'guest id needed' using errcode = '22023'; end if;
  if p_daily then p_mode := 'move'; p_timer := null; end if;
  if p_mode is null or p_mode not in ('move', 'nomove', 'nmpz') then raise exception 'bad mode' using errcode = '22023'; end if;
  if p_timer is not null and p_timer not in (30, 60, 120, 180) then raise exception 'bad timer' using errcode = '22023'; end if;

  if p_daily then
    select * into g from public.wou_games
     where daily = today and ((uid is not null and user_id = uid) or (uid is null and user_id is null and anon_id = p_anon));
    if found then
      if g.finished_at is not null then
        return jsonb_build_object('error', 'daily-done', 'game', g.id, 'total', g.total, 'day', today);
      end if;
      return jsonb_build_object('game', g.id, 'mode', g.mode, 'timer', g.timer_s, 'daily', today, 'rounds', 5, 'resume', true);
    end if;
  end if;

  -- rate limits: a player 6 a minute / 80 an hour; all guests together 1500 an hour
  select count(*) filter (where created_at > now() - interval '1 minute'), count(*)
    into n_min, n_hour
    from public.wou_games
   where created_at > now() - interval '1 hour'
     and ((uid is not null and user_id = uid) or (uid is null and user_id is null and anon_id = p_anon));
  if n_min >= 6 or n_hour >= 80 then return jsonb_build_object('error', 'rate-limit'); end if;
  if uid is null and (select count(*) from public.wou_games where user_id is null and created_at > now() - interval '1 hour') >= 1500 then
    return jsonb_build_object('error', 'rate-limit');
  end if;

  daily_ids := public.wou_daily_set(today);
  if p_daily then
    ids := daily_ids;
  else
    -- five random places, never today's daily ones, not one this player saw in his last 12 games (when the pool allows),
    -- at most one per commune
    with seen as (
      select unnest(location_ids) as id from (
        select location_ids from public.wou_games
         where (uid is not null and user_id = uid) or (uid is null and user_id is null and anon_id = p_anon)
         order by created_at desc limit 12) r
    ), pool as (
      select l.id, l.commune, (l.id in (select id from seen)) as was_seen, random() * case when l.is360 then 0.4 else 1 end as r   -- 360s (walk + look all around) come up about twice as often
        from public.wou_locations l
       where l.active and l.id <> all(daily_ids)
    ), one_per_commune as (
      select distinct on (commune) id, was_seen, r from pool order by commune, was_seen, r
    )
    select array_agg(id) into ids from (select id from one_per_commune order by was_seen, r limit 5) s;
    if ids is null or cardinality(ids) < 5 then raise exception 'not enough locations'; end if;
  end if;

  insert into public.wou_games(user_id, anon_id, mode, timer_s, daily, location_ids)
  values (uid, case when uid is null then p_anon end, p_mode, p_timer, case when p_daily then today end, ids)
  returning * into g;
  return jsonb_build_object('game', g.id, 'mode', g.mode, 'timer', g.timer_s, 'daily', g.daily, 'rounds', 5, 'resume', false);
exception when unique_violation then
  return jsonb_build_object('error', 'daily-busy');
end $$;
revoke all on function public.wou_start(text, integer, boolean, uuid) from public;
grant execute on function public.wou_start(text, integer, boolean, uuid) to anon, authenticated;

-- The current round: starts the next one when the last was guessed, or hands back the open one (its clock keeps running).
-- Returns the token only, never where it is.
create or replace function public.wou_round(p_game uuid, p_anon uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  g public.wou_games := public.wou_own_game(p_game, p_anon);
  r public.wou_rounds;
  loc public.wou_locations;
  next_n integer;
begin
  if g.finished_at is not null then return jsonb_build_object('error', 'finished'); end if;
  select * into r from public.wou_rounds where game_id = g.id order by n desc limit 1;
  if not found or r.guessed_at is not null then
    next_n := coalesce(r.n, 0) + 1;
    if next_n > 5 then return jsonb_build_object('error', 'finished'); end if;
    insert into public.wou_rounds(game_id, n, location_id) values (g.id, next_n, g.location_ids[next_n])
    on conflict (game_id, n) do nothing;
    select * into r from public.wou_rounds where game_id = g.id and n = next_n;
  end if;
  select * into loc from public.wou_locations where id = r.location_id;
  return jsonb_build_object(
    'n', r.n, 'rounds', 5, 'token', public.wou_token(loc, g.mode),
    'pano', loc.is360, 'move', (g.mode = 'move' and loc.can_move), 'pan', g.mode <> 'nmpz', 'zoom', g.mode <> 'nmpz',
    'timer', g.timer_s, 'elapsed_ms', floor(extract(epoch from now() - r.started_at) * 1000)::bigint,
    'total', g.total);
end $$;
revoke all on function public.wou_round(uuid, uuid) from public;
grant execute on function public.wou_round(uuid, uuid) to anon, authenticated;

-- A guess (p_lat/p_lon null = the time ran out). The server measures the distance and the points; the answer comes back.
create or replace function public.wou_guess(p_game uuid, p_n integer, p_lat double precision, p_lon double precision, p_anon uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  g public.wou_games := public.wou_own_game(p_game, p_anon);
  r public.wou_rounds;
  loc public.wou_locations;
  elapsed double precision;
  d double precision;
  pts integer;
  late boolean := false;
  board text;
  new_total integer;
begin
  select * into r from public.wou_rounds where game_id = g.id and n = p_n for update;
  if not found then raise exception 'no such round' using errcode = 'P0002'; end if;
  select * into loc from public.wou_locations where id = r.location_id;
  if r.guessed_at is null then
    if exists (select 1 from public.wou_rounds where game_id = g.id and n > p_n) then raise exception 'old round' using errcode = '22023'; end if;
    elapsed := extract(epoch from clock_timestamp() - r.started_at);
    if elapsed < 1.5 then return jsonb_build_object('error', 'too-fast'); end if;
    if (p_lat is null) <> (p_lon is null) then raise exception 'bad guess' using errcode = '22023'; end if;
    if p_lat is not null and (p_lat not between -90 and 90 or p_lon not between -180 and 180 or p_lat = 'NaN' or p_lon = 'NaN') then
      raise exception 'bad guess' using errcode = '22023';
    end if;
    if g.timer_s is not null and elapsed > g.timer_s + 4 then late := true; end if;
    d := case when p_lat is null then null else public.wou_haversine_m(p_lat, p_lon, loc.lat, loc.lon) end;
    pts := case when late then 0 else public.wou_points(d) end;
    update public.wou_rounds
       set guessed_at = clock_timestamp(), guess_lat = case when late then null else p_lat end,
           guess_lon = case when late then null else p_lon end,
           distance_m = case when late or d is null then null else round(d)::integer end, score = pts
     where game_id = g.id and n = p_n
     returning * into r;
    update public.wou_games
       set total = total + pts, finished_at = case when p_n = 5 then now() end
     where id = g.id
     returning total into new_total;
    -- the arcade board (best game per account and mode); daily games count there too
    if p_n = 5 and g.user_id is not null then
      board := case g.mode when 'move' then 'wou' when 'nomove' then 'wou-nomove' else 'wou-nmpz' end;
      insert into public.scores(user_id, username, game_id, game_name, score, updated_at)
      values (g.user_id, coalesce((select username from public.profiles where id = g.user_id), '?'), board,
              case g.mode when 'move' then 'Wou ass dat?' when 'nomove' then 'Wou ass dat? (ouni Beweegen)' else 'Wou ass dat? (NMPZ)' end,
              new_total, now())
      on conflict (user_id, game_id) do update set score = greatest(scores.score, excluded.score), updated_at = now()
        where excluded.score > scores.score;
    end if;
  else
    select total into new_total from public.wou_games where id = g.id;
  end if;
  return jsonb_build_object(
    'n', r.n, 'score', r.score, 'distance_m', r.distance_m, 'late', (r.guess_lat is null and r.score = 0),
    'guess', case when r.guess_lat is null then null else jsonb_build_array(r.guess_lat, r.guess_lon) end,
    'answer', jsonb_build_array(round(loc.lat::numeric, 6), round(loc.lon::numeric, 6)),
    'commune', loc.commune, 'region', loc.region, 'author', loc.author, 'license', loc.license,
    'captured', to_char(loc.captured_at at time zone 'Europe/Luxembourg', 'YYYY-MM-DD'),
    'total', new_total, 'finished', r.n = 5, 'daily', g.daily, 'ranked', g.user_id is not null);
end $$;
revoke all on function public.wou_guess(uuid, integer, double precision, double precision, uuid) from public;
grant execute on function public.wou_guess(uuid, integer, double precision, double precision, uuid) to anon, authenticated;

-- Every guessed round of a game (the final screen, or a reload in the middle): answers only for guessed rounds.
create or replace function public.wou_summary(p_game uuid, p_anon uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare g public.wou_games := public.wou_own_game(p_game, p_anon);
begin
  return jsonb_build_object(
    'game', g.id, 'mode', g.mode, 'timer', g.timer_s, 'daily', g.daily, 'total', g.total, 'finished', g.finished_at is not null, 'ranked', g.user_id is not null,
    'rounds', coalesce((select jsonb_agg(jsonb_build_object(
        'n', r.n, 'score', r.score, 'distance_m', r.distance_m,
        'guess', case when r.guess_lat is null then null else jsonb_build_array(r.guess_lat, r.guess_lon) end,
        'answer', jsonb_build_array(round(l.lat::numeric, 6), round(l.lon::numeric, 6)),
        'commune', l.commune, 'region', l.region, 'author', l.author, 'license', l.license,
        'captured', to_char(l.captured_at at time zone 'Europe/Luxembourg', 'YYYY-MM-DD')) order by r.n)
      from public.wou_rounds r join public.wou_locations l on l.id = r.location_id
     where r.game_id = g.id and r.guessed_at is not null), '[]'::jsonb));
end $$;
revoke all on function public.wou_summary(uuid, uuid) from public;
grant execute on function public.wou_summary(uuid, uuid) to anon, authenticated;

-- Today's daily for this player: not played / running / finished (+ total), so the menu can say so.
create or replace function public.wou_daily_status(p_anon uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  g public.wou_games;
begin
  select * into g from public.wou_games
   where daily = public.lux_today() and ((uid is not null and user_id = uid) or (uid is null and user_id is null and anon_id = p_anon));
  if not found then return jsonb_build_object('day', public.lux_today(), 'state', 'open'); end if;
  return jsonb_build_object('day', g.daily, 'state', case when g.finished_at is null then 'running' else 'done' end,
                            'game', g.id, 'total', g.total);
end $$;
revoke all on function public.wou_daily_status(uuid) from public;
grant execute on function public.wou_daily_status(uuid) to anon, authenticated;

-- The daily board: top 10 of a day plus the caller's row; total = how many accounts finished. Public to read.
create or replace function public.wou_daily_board(p_day date default null)
returns table(rank integer, username text, total integer, is_self boolean, players integer)
language plpgsql stable security definer set search_path = public as $$
begin
  return query
    with target as (select coalesce(p_day, public.lux_today()) as d),
    ranked as (
      select g.user_id, g.total, (row_number() over (order by g.total desc, g.finished_at, g.user_id))::integer as position,
             (count(*) over ())::integer as n
        from public.wou_games g, target t
       where g.daily = t.d and g.finished_at is not null and g.user_id is not null
         and not exists (select 1 from public.leaderboard_bans b where b.user_id = g.user_id)
    )
    select r.position, coalesce(p.username, '?'), r.total, coalesce(r.user_id = auth.uid(), false), r.n
      from ranked r left join public.profiles p on p.id = r.user_id
     where r.position <= 10 or r.user_id = auth.uid()
     order by r.position;
end $$;
revoke all on function public.wou_daily_board(date) from public;
grant execute on function public.wou_daily_board(date) to anon, authenticated;

-- ---------- the arcade boards wou / wou-* are server-written only ----------
-- wou_guess() runs as the function owner; a REST call runs as anon / authenticated: those rows are dropped silently
-- (the arcade hub still upserts the reported final score, like for every game: it simply does not land).
create or replace function public.wou_scores_server_only()
returns trigger language plpgsql as $$
begin
  if (new.game_id = 'wou' or new.game_id like 'wou-%') and current_user in ('anon', 'authenticated') then
    return null;
  end if;
  return new;
end $$;
drop trigger if exists wou_scores_server_only on public.scores;
create trigger wou_scores_server_only before insert or update on public.scores
  for each row execute function public.wou_scores_server_only();

-- ---------- retention: finished/abandoned normal games after 30 days (their best stays on the board); dailies stay ----------
do $$
begin
  perform cron.schedule('wou-purge', '41 3 * * *',
    'delete from public.wou_games where daily is null and created_at < now() - interval ''30 days''');
exception when others then
  raise notice 'pg_cron job wou-purge not scheduled: %', sqlerrm;
end $$;

-- ---------- check ----------
select (select count(*) from pg_proc where proname like 'wou\_%') as functions,
       (select count(*) from pg_trigger where tgname = 'wou_scores_server_only') as trigger,
       (select count(*) from vault.secrets where name in ('wou_token_key', 'wou_mac_key', 'wou_daily_seed')) as secrets,
       (select count(*) from public.wou_locations) as locations;

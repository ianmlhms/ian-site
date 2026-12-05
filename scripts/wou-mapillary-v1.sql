-- =============================================================
-- wou-mapillary-v1.sql   Wou ass dat?: Mapillary pictures (real streets) next to Panoramax   -- APPLIED 5 Dec 2026 (verified with scripts/wou/live_check.mjs)
-- Run from /Users/Ian/work/ian-site:   supabase db query --linked -f scripts/wou-mapillary-v1.sql
-- ADDITIVE ONLY: new columns on public.wou_locations (all with defaults, old rows stay Panoramax), new versions of
-- wou_token / wou_round / wou_guess / wou_summary / wou_daily_set (same signatures). Idempotent (safe to re-run).
--
-- * A Mapillary row keeps its Mapillary image id in ext_id and its sequence id in ext_seq. image_id / collection_id (uuid,
--   not null, unique) get a stable uuid made from those ids, instance = https://www.mapillary.com.
-- * The token for a Mapillary row is {s:'m', i: image id, c: sequence id, a, o, m, p, e}: the Worker (cloudflare/wou-img)
--   looks the picture up with its own Mapillary token. The browser still never sees an id, a URL or a coordinate in a round.
-- * road = the OSM highway type next to the start frame (scripts/wou/curate_mly.py); daily_ok = a recognisable 360 street
--   place picked for the daily challenge (the daily uses only those while there are at least 30).
-- * The round answer now says which source the picture is from (for the neutral credit during the round); the guess /
--   summary answers add the creator's page link for Mapillary (only after the guess).
-- The places themselves are NOT in this file (public repo): they are loaded from the private WouAssDat/mly_locations.sql.
-- =============================================================

alter table public.wou_locations add column if not exists source text not null default 'panoramax';
alter table public.wou_locations add column if not exists ext_id text;
alter table public.wou_locations add column if not exists ext_seq text;
alter table public.wou_locations add column if not exists road text;
alter table public.wou_locations add column if not exists daily_ok boolean not null default false;
alter table public.wou_locations add column if not exists quality real;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'wou_locations_source_check') then
    alter table public.wou_locations add constraint wou_locations_source_check check (source in ('panoramax', 'mapillary'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'wou_locations_mly_ids_check') then
    alter table public.wou_locations add constraint wou_locations_mly_ids_check
      check (source <> 'mapillary' or (ext_id ~ '^[0-9]{5,20}$' and ext_seq ~ '^[A-Za-z0-9_-]{5,64}$'));
  end if;
end $$;
create unique index if not exists wou_locations_ext on public.wou_locations (source, ext_id) where ext_id is not null;
revoke all on table public.wou_locations from public, anon, authenticated;

-- the round token (see wou-v1.sql): Panoramax as before, Mapillary with its own ids
create or replace function public.wou_token(p_loc public.wou_locations, p_mode text)
returns text language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  k bytea := decode(public.wou_secret('wou_token_key'), 'hex');
  m bytea := decode(public.wou_secret('wou_mac_key'), 'hex');
  iv bytea := extensions.gen_random_bytes(16);
  payload text;
  ct bytea;
  tag bytea;
  can_walk integer := case when p_mode = 'move' and p_loc.can_move then 1 else 0 end;
  expires bigint := floor(extract(epoch from now() + interval '3 hours'))::bigint;
begin
  if p_loc.source = 'mapillary' then
    payload := json_build_object(
      's', 'm', 'i', p_loc.ext_id, 'c', p_loc.ext_seq,
      'a', round(p_loc.lat::numeric, 6), 'o', round(p_loc.lon::numeric, 6),
      'm', can_walk, 'p', p_loc.is360::int, 'e', expires)::text;
  else
    payload := json_build_object(
      'i', p_loc.image_id, 'c', p_loc.collection_id, 'h', p_loc.instance,
      'a', round(p_loc.lat::numeric, 6), 'o', round(p_loc.lon::numeric, 6),
      'm', can_walk, 'p', p_loc.is360::int, 'e', expires)::text;
  end if;
  ct := extensions.encrypt_iv(convert_to(payload, 'utf8'), k, iv, 'aes-cbc/pad:pkcs');
  tag := substring(extensions.hmac(iv || ct, m, 'sha256') from 1 for 16);
  return translate(rtrim(replace(encode(iv || ct || tag, 'base64'), E'\n', ''), '='), '+/', '-_');
end $$;
revoke all on function public.wou_token(public.wou_locations, text) from public, anon, authenticated;

-- the picture's own page, only ever sent after the guess
create or replace function public.wou_photo_link(p_loc public.wou_locations)
returns text language sql stable as $$
  select case when p_loc.source = 'mapillary' then 'https://www.mapillary.com/app/?pKey=' || p_loc.ext_id end
$$;
revoke all on function public.wou_photo_link(public.wou_locations) from public, anon, authenticated;

-- today's five: recognisable 360 street places (daily_ok) once there are enough of them, else any 360 (as before)
create or replace function public.wou_daily_set(p_day date)
returns integer[] language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  ids integer[];
  seed text := public.wou_secret('wou_daily_seed');
  only_ok boolean := (select count(*) >= 30 from public.wou_locations where active and is360 and daily_ok);
begin
  select location_ids into ids from public.wou_daily where day = p_day;
  if found then return ids; end if;
  with recent as (
    select unnest(location_ids) as id from public.wou_daily where day between p_day - 25 and p_day - 1
  ), pool as (
    select l.id, l.region, extensions.digest(seed || ':' || p_day::text || ':' || l.id::text, 'sha256') as h
      from public.wou_locations l
     where l.active and l.is360 and (l.daily_ok or not only_ok) and l.id not in (select id from recent)
  ), ranked as (
    select id, h, row_number() over (partition by region order by h) as rn from pool
  )
  select array_agg(id order by rn, h) into ids
    from (select id, rn, h from ranked order by rn, h limit 5) s;
  if ids is null or cardinality(ids) < 5 then
    select array_agg(id order by h) into ids from (
      select l.id, extensions.digest(seed || ':' || p_day::text || ':' || l.id::text, 'sha256') as h
        from public.wou_locations l where l.active and l.is360 and (l.daily_ok or not only_ok) order by 2 limit 5) s;
  end if;
  if ids is null or cardinality(ids) < 5 then raise exception 'not enough locations for the daily'; end if;
  insert into public.wou_daily(day, location_ids) values (p_day, ids) on conflict (day) do nothing;
  select location_ids into ids from public.wou_daily where day = p_day;
  return ids;
end $$;
revoke all on function public.wou_daily_set(date) from public, anon, authenticated;

-- the current round (wou-v1.sql) + which source the picture comes from (for the credit line; no id, no place)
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
    'n', r.n, 'rounds', 5, 'token', public.wou_token(loc, g.mode), 'source', loc.source,
    'pano', loc.is360, 'move', (g.mode = 'move' and loc.can_move), 'pan', g.mode <> 'nmpz', 'zoom', g.mode <> 'nmpz',
    'timer', g.timer_s, 'elapsed_ms', floor(extract(epoch from now() - r.started_at) * 1000)::bigint,
    'total', g.total);
end $$;
revoke all on function public.wou_round(uuid, uuid) from public;
grant execute on function public.wou_round(uuid, uuid) to anon, authenticated;

-- a guess (wou-v1.sql) + source and photo link in the answer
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
    'source', loc.source, 'link', public.wou_photo_link(loc),
    'captured', to_char(loc.captured_at at time zone 'Europe/Luxembourg', 'YYYY-MM-DD'),
    'total', new_total, 'finished', r.n = 5, 'daily', g.daily, 'ranked', g.user_id is not null);
end $$;
revoke all on function public.wou_guess(uuid, integer, double precision, double precision, uuid) from public;
grant execute on function public.wou_guess(uuid, integer, double precision, double precision, uuid) to anon, authenticated;

-- every guessed round of a game (wou-v1.sql) + source and photo link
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
        'source', l.source, 'link', public.wou_photo_link(l),
        'captured', to_char(l.captured_at at time zone 'Europe/Luxembourg', 'YYYY-MM-DD')) order by r.n)
      from public.wou_rounds r join public.wou_locations l on l.id = r.location_id
     where r.game_id = g.id and r.guessed_at is not null), '[]'::jsonb));
end $$;
revoke all on function public.wou_summary(uuid, uuid) from public;
grant execute on function public.wou_summary(uuid, uuid) to anon, authenticated;

-- ---------- check ----------
select (select count(*) from public.wou_locations where source = 'mapillary') as mapillary,
       (select count(*) from public.wou_locations where source = 'panoramax') as panoramax,
       (select count(*) from public.wou_locations where active) as active,
       (select count(*) from public.wou_locations where active and daily_ok) as daily_ok;

-- Front seat (vir.html): trips of two brothers. Only their two accounts can read or write, by RLS.
-- The balance is never stored; the page recalculates it from the trips.
-- Seats are 'a' and 'b'; who is who lives in front_seat_people.
begin;

create table if not exists public.front_seat_people (
  user_id uuid primary key references auth.users(id) on delete cascade,
  seat text not null unique check (seat in ('a','b')),
  name text not null
);

-- The "home" button: a place {name, lat, lon}. The address is data, set by hand, never in this repo.
alter table public.front_seat_people add column if not exists home jsonb;
-- Places the map search does not know: [{name, lat, lon}], set by hand like home.
alter table public.front_seat_people add column if not exists places jsonb;

create or replace function public.front_seat_member() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.front_seat_people where user_id = auth.uid()) $$;

create or replace function public.front_seat_legs_ok(legs jsonb) returns boolean
language plpgsql immutable set search_path = public as $$
declare l jsonb;
begin
  if jsonb_typeof(legs) <> 'array' or jsonb_array_length(legs) not between 1 and 12 then return false; end if;
  for l in select * from jsonb_array_elements(legs) loop
    if not coalesce(
          char_length(l->'from'->>'name') between 1 and 200
      and char_length(l->'to'->>'name') between 1 and 200
      and jsonb_typeof(l->'min') = 'number' and (l->>'min')::numeric between 0 and 1440
      and jsonb_typeof(l->'a') = 'boolean' and jsonb_typeof(l->'b') = 'boolean' and jsonb_typeof(l->'adult') = 'boolean'
      and jsonb_typeof(l->'front') in ('string','null')
      and coalesce(l->>'front','a') in ('a','b'), false)
    then return false; end if;
  end loop;
  return true;
end $$;

create table if not exists public.front_seat_trips (
  id uuid primary key default gen_random_uuid(),
  legs jsonb not null check (public.front_seat_legs_ok(legs)),
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz,
  updated_by uuid,
  deleted_at timestamptz
);

-- Append-only: every change, with who and when. Written only by the trigger below.
create table if not exists public.front_seat_log (
  id bigint generated always as identity primary key,
  trip_id uuid not null,
  action text not null check (action in ('add','edit','delete')),
  by_user uuid,
  at timestamptz not null default now(),
  legs jsonb not null
);

create or replace function public.front_seat_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now(); new.created_by := auth.uid();
    new.updated_at := null; new.updated_by := null; new.deleted_at := null;
  else
    new.created_at := old.created_at; new.created_by := old.created_by;
    new.updated_at := now(); new.updated_by := auth.uid();
    if new.deleted_at is not null then new.deleted_at := coalesce(old.deleted_at, now()); end if;
  end if;
  return new;
end $$;

create or replace function public.front_seat_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.front_seat_log (trip_id, action, by_user, legs) values (
    new.id,
    case when tg_op = 'INSERT' then 'add' when new.deleted_at is not null then 'delete' else 'edit' end,
    auth.uid(), new.legs);
  return null;
end $$;

drop trigger if exists front_seat_stamp on public.front_seat_trips;
create trigger front_seat_stamp before insert or update on public.front_seat_trips
  for each row execute function public.front_seat_stamp();
drop trigger if exists front_seat_audit on public.front_seat_trips;
create trigger front_seat_audit after insert or update on public.front_seat_trips
  for each row execute function public.front_seat_audit();

alter table public.front_seat_people enable row level security;
alter table public.front_seat_trips enable row level security;
alter table public.front_seat_log enable row level security;

revoke all on public.front_seat_people, public.front_seat_trips, public.front_seat_log from anon, authenticated;
grant select on public.front_seat_people, public.front_seat_log, public.front_seat_trips to authenticated;
-- No delete grant and no grant on the who/when columns: deleting is setting deleted_at, and it is logged.
grant insert (legs) on public.front_seat_trips to authenticated;
grant update (legs, deleted_at) on public.front_seat_trips to authenticated;

revoke all on function public.front_seat_member() from public, anon;
grant execute on function public.front_seat_member() to authenticated;
revoke all on function public.front_seat_audit(), public.front_seat_stamp() from public, anon, authenticated;

drop policy if exists front_seat_read on public.front_seat_people;
create policy front_seat_read on public.front_seat_people for select to authenticated using (public.front_seat_member());
drop policy if exists front_seat_read on public.front_seat_log;
create policy front_seat_read on public.front_seat_log for select to authenticated using (public.front_seat_member());
drop policy if exists front_seat_read on public.front_seat_trips;
create policy front_seat_read on public.front_seat_trips for select to authenticated using (public.front_seat_member());
drop policy if exists front_seat_add on public.front_seat_trips;
create policy front_seat_add on public.front_seat_trips for insert to authenticated with check (public.front_seat_member());
drop policy if exists front_seat_edit on public.front_seat_trips;
create policy front_seat_edit on public.front_seat_trips for update to authenticated
  using (public.front_seat_member() and deleted_at is null) with check (public.front_seat_member());

insert into public.front_seat_people (user_id, seat, name)
  select id, case username when 'ian' then 'a' else 'b' end, case username when 'ian' then 'Ian' else 'Quinn' end
  from public.profiles where username in ('ian','Quinn')
  on conflict do nothing;

commit;

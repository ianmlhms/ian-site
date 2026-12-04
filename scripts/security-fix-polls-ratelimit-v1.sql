-- =============================================================
-- security-fix-polls-ratelimit-v1.sql  -- APPLIED 4 Dec 2026
-- Run:  supabase db query --linked -f scripts/security-fix-polls-ratelimit-v1.sql
--
-- What it closes (LOW)  Any signed-in account could create unlimited
--   polls (direct INSERT, policy polls_insert_any). Now max 10 new
--   polls per user per hour; errcode 53400 (same as the kart flood
--   guard), message in Luxembourgish. polls.html shows it.
-- Service-role / SQL inserts (auth.uid() null) are not limited.
-- Idempotent.
-- =============================================================
create or replace function public.polls_rate_limit()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  c_max_hour constant integer := 10;
  recent integer;
begin
  if auth.uid() is null then
    return new;
  end if;
  select count(*) into recent
    from public.polls p
   where p.created_by = auth.uid()
     and p.created_at > now() - interval '1 hour';
  if recent >= c_max_hour then
    raise exception 'Ze vill Ëmfroen an ëmmer enger Stonn, probéier et méi spéit nach eng Kéier.'
      using errcode = '53400';
  end if;
  return new;
end $function$;

drop trigger if exists polls_rate_limit on public.polls;
create trigger polls_rate_limit
  before insert on public.polls
  for each row execute function public.polls_rate_limit();

select tgname, tgenabled from pg_trigger
 where tgrelid = 'public.polls'::regclass and tgname = 'polls_rate_limit';

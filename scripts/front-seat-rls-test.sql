-- Database access test for front-seat-v1.sql: as seat a, seat b, a signed-in stranger and anon.
-- Everything runs in one transaction that is rolled back, so no test row survives.
--   supabase db query --linked -f scripts/front-seat-rls-test.sql   (success = one row "ok")
begin;
do $$
declare
  ua uuid := (select user_id from front_seat_people where seat = 'a');
  ub uuid := (select user_id from front_seat_people where seat = 'b');
  stranger uuid := gen_random_uuid();
  leg jsonb := '[{"from":{"name":"Test A"},"to":{"name":"Test B"},"min":10,"a":true,"b":true,"adult":false,"front":"a"}]';
  t uuid; n int; q text;
begin
  assert ua is not null and ub is not null, 'both seats must be mapped';

  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into front_seat_trips (legs) values (leg) returning id into t;
  assert (select created_by from front_seat_trips where id = t) = ua, 'a: created_by';
  begin insert into front_seat_trips (legs, created_by) values (leg, ub); raise exception 'forged created_by';
  exception when insufficient_privilege then null; end;
  begin delete from front_seat_trips where id = t; raise exception 'hard delete';
  exception when insufficient_privilege then null; end;
  begin update front_seat_log set by_user = ub; raise exception 'log rewritten';
  exception when insufficient_privilege then null; end;
  begin insert into front_seat_trips (legs) values ('[{"min":-1}]'); raise exception 'bad legs';
  exception when check_violation then null; end;

  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  assert (select count(*) from front_seat_trips where id = t) = 1, 'b reads';
  update front_seat_trips set legs = jsonb_set(legs, '{0,front}', '"b"') where id = t;
  assert (select updated_by = ub and created_by = ua from front_seat_trips where id = t), 'b: edit is stamped';
  update front_seat_trips set deleted_at = now() where id = t;
  assert (select array_agg(action order by id) from front_seat_log where trip_id = t) = array['add','edit','delete'], 'log';
  update front_seat_trips set deleted_at = null where id = t;
  get diagnostics n = row_count; assert n = 0, 'a deleted trip stays deleted';

  perform set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated')::text, true);
  assert (select count(*) from front_seat_trips) + (select count(*) from front_seat_log) + (select count(*) from front_seat_people) = 0, 'stranger sees nothing';
  begin insert into front_seat_trips (legs) values (leg); raise exception 'stranger insert';
  exception when insufficient_privilege then null; end;
  update front_seat_trips set legs = leg; get diagnostics n = row_count; assert n = 0, 'stranger update';

  set local role anon;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  foreach q in array array['select 1 from front_seat_trips', 'select 1 from front_seat_log', 'select 1 from front_seat_people',
    'insert into front_seat_trips (legs) values (''[]'')', 'update front_seat_trips set deleted_at = now()', 'delete from front_seat_trips', 'select front_seat_member()'] loop
    begin execute q; raise exception 'anon allowed: %', q; exception when insufficient_privilege then null; end;
  end loop;
end $$;
reset role;
select 'ok' as result;
rollback;

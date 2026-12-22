-- One lesson's own number of places, and staff_change_lesson: free times and every way of booking respect the places, customers can't join a
-- one-to-one lesson staff opened up, a change happens for everyone in the lesson or not at all, and the right people are told.
-- Rolls back; "PASS" means all held. Times are Asia/Singapore.
begin;
insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@test.test'), ('00000000-0000-0000-0000-0000000000a2', 'tan@test.test'),
  ('00000000-0000-0000-0000-0000000000a3', 'desk@test.test'), ('00000000-0000-0000-0000-0000000000b1', 'other@test.test');
insert into public.workspaces(id, name, slug) values
  ('10000000-0000-0000-0000-00000000000a', 'Studio A', 'studio-a'), ('10000000-0000-0000-0000-00000000000b', 'Studio B', 'studio-b');
insert into public.members(workspace_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'provider'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3', 'front_desk'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.providers(id, workspace_id, name, user_id) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'Tan', '00000000-0000-0000-0000-0000000000a2'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'Lim', null),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'B', null);
insert into public.services(id, workspace_id, name, duration_min, capacity, eligible_levels, is_trial) values
  ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 'Solo', 60, 1, '{}', false),
  ('50000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-00000000000a', 'Group', 60, 3, '{}', false),
  ('50000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-00000000000a', 'Sec only', 60, 1, '{Sec 1}', false),
  ('50000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-00000000000a', 'Trial', 60, 1, '{}', true),
  ('50000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 'Other', 60, 1, '{}', false);
insert into public.provider_services select p.id, s.id from public.providers p join public.services s using (workspace_id)
  where not (p.name = 'Lim' and s.name = 'Sec only');
insert into public.availability_rules(workspace_id, provider_id, weekday, start_time, end_time)
  select p.workspace_id, p.id, w, '09:00'::time, '17:00'::time from public.providers p cross join generate_series(0, 6) w;
create function pg_temp.at(day date, t time) returns timestamptz language sql as $$ select (day + t) at time zone 'Asia/Singapore' $$;
create function pg_temp.free(s uuid, p uuid, d date, t time) returns boolean language sql as
  $$ select exists (select 1 from public.bookable_times(s, d, d, p) x where x.start_at = pg_temp.at(d, t)) $$;
create function pg_temp.told(b uuid) returns text language sql security definer as
  $$ select coalesce(string_agg(audience || ':' || kind || ':' || coalesce((select name from public.providers where id = provider_id), '-'), ' ' order by audience, kind), '')
     from public.notifications where payload->>'booking_id' = b::text $$;
create function pg_temp.forget() returns void language sql security definer as $$ delete from public.notifications $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare wa uuid := '10000000-0000-0000-0000-00000000000a'; solo uuid := '50000000-0000-0000-0000-000000000001'; grp uuid := '50000000-0000-0000-0000-000000000002';
        sec uuid := '50000000-0000-0000-0000-000000000003'; tri uuid := '50000000-0000-0000-0000-000000000004';
        tan uuid := '20000000-0000-0000-0000-0000000000a1'; lim uuid := '20000000-0000-0000-0000-0000000000a2';
        d date := current_date + 14; a uuid; b uuid; c uuid; e uuid; r text; k bookings; n int;
begin
  -- a one-to-one lesson for up to 3: staff can add two more, a fourth is refused, and everyone has the same number
  select booking_id into a from public.staff_book(wa, solo, tan, pg_temp.at(d, '09:00'), 'Ann', '90000001', p_capacity => 3);
  if (select capacity from bookings where id = a) is distinct from 3 or (select exclusive from bookings where id = a) then raise exception 'FAIL: own places not kept'; end if;
  if not pg_temp.free(solo, tan, d, '09:00') then raise exception 'FAIL: staff should see the open places'; end if;
  select booking_id into b from public.staff_book(wa, solo, tan, pg_temp.at(d, '09:00'), 'Bob', '90000002');
  if b is null or (select capacity from bookings where id = b) is distinct from 3 or (select exclusive from bookings where id = b) then raise exception 'FAIL: joining did not take the places'; end if;
  if exists (select 1 from public.staff_book(wa, solo, tan, pg_temp.at(d, '09:00'), 'Cat', '90000003', p_capacity => 2)) then raise exception 'FAIL: fewer places than people'; end if;
  select booking_id into c from public.staff_book(wa, solo, tan, pg_temp.at(d, '09:00'), 'Cat', '90000003');
  if c is null or pg_temp.free(solo, tan, d, '09:00') then raise exception 'FAIL: should be full at 3'; end if;
  if exists (select 1 from public.staff_book(wa, solo, tan, pg_temp.at(d, '09:00'), 'Dan', '90000004')) then raise exception 'FAIL: fourth person'; end if;
  if pg_temp.free(grp, tan, d, '09:00') then raise exception 'FAIL: another service at the same time'; end if;
  -- no number given: exactly as before
  select booking_id into e from public.staff_book(wa, solo, tan, pg_temp.at(d, '10:00'), 'Eve', '90000005');
  if (select capacity from bookings where id = e) is not null or not (select exclusive from bookings where id = e) or pg_temp.free(solo, tan, d, '10:00') then raise exception 'FAIL: usual one-to-one'; end if;
  -- the usual number is stored as "usual"; a group can be made smaller
  select booking_id into e from public.staff_book(wa, grp, tan, pg_temp.at(d, '11:00'), 'Fay', '90000006', p_capacity => 3);
  if (select capacity from bookings where id = e) is not null then raise exception 'FAIL: usual number should stay empty'; end if;
  select booking_id into e from public.staff_book(wa, grp, tan, pg_temp.at(d, '12:00'), 'Gus', '90000007', p_capacity => 1);
  if pg_temp.free(grp, tan, d, '12:00') or not (select exclusive from bookings where id = e) then raise exception 'FAIL: private group lesson can still be joined'; end if;
  begin perform public.staff_book(wa, solo, tan, pg_temp.at(d, '13:00'), 'X', p_capacity => 0); raise exception 'FAIL: 0 places'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;

  -- one person leaving takes the usual number with them, the others keep theirs
  if public.reschedule_booking(c, pg_temp.at(d, '14:00'), false) <> 'rescheduled' then raise exception 'FAIL: move one'; end if;
  if (select capacity from bookings where id = c) is not null or not (select exclusive from bookings where id = c) then raise exception 'FAIL: leaver kept the places'; end if;
  if (select min(capacity) from bookings where id in (a, b)) <> 3 then raise exception 'FAIL: the others lost their places'; end if;
  -- and back in again
  if public.reschedule_booking(c, pg_temp.at(d, '09:00'), false) <> 'rescheduled' then raise exception 'FAIL: rejoin'; end if;
  if (select capacity from bookings where id = c) is distinct from 3 then raise exception 'FAIL: rejoin places'; end if;

  -- the whole lesson: refused when somebody is left out, when there are too few places, or when the length runs into the next one
  if public.staff_change_lesson(array[a, b], solo, tan, pg_temp.at(d, '15:00'), 60, 3) <> 'stale' then raise exception 'FAIL: stale'; end if;
  if public.staff_change_lesson(array[a, b, c], solo, tan, pg_temp.at(d, '09:00'), 60, 2) <> 'full' then raise exception 'FAIL: full'; end if;
  if public.staff_change_lesson(array[a, b, c], solo, tan, pg_temp.at(d, '09:00'), 90, 3) <> 'clash' then raise exception 'FAIL: clash'; end if;
  if public.staff_change_lesson(array[a, b, c], solo, tan, pg_temp.at(d, '10:00'), 60, 3) <> 'unavailable' then raise exception 'FAIL: taken time'; end if;
  if public.staff_change_lesson(array[a, b, c], solo, tan, pg_temp.at(d, '20:00'), 60, 3) <> 'unavailable' then raise exception 'FAIL: outside hours'; end if;
  if public.staff_change_lesson(array[a, b, c], sec, lim, pg_temp.at(d, '09:00'), 60, 3) <> 'not_found' then raise exception 'FAIL: person does not do this service'; end if;
  if public.staff_change_lesson(array[a, b, c], tri, tan, pg_temp.at(d, '09:00'), 60, 3) <> 'not_found' then raise exception 'FAIL: into a trial'; end if;
  if public.staff_change_lesson(array[a, a], solo, tan, pg_temp.at(d, '09:00'), 60, 3) <> 'not_found' then raise exception 'FAIL: same person twice'; end if;
  if (select count(*) from bookings where id in (a, b, c) and start_at = pg_temp.at(d, '09:00') and end_at = pg_temp.at(d, '10:00') and capacity = 3 and provider_id = tan) <> 3 then raise exception 'FAIL: a refusal changed something'; end if;

  -- places and length only: nobody is told
  perform pg_temp.forget();
  if public.staff_change_lesson(array[a, b, c], solo, tan, pg_temp.at(d, '09:00'), 45, 5) <> 'changed' then raise exception 'FAIL: size and length'; end if;
  if (select count(*) from bookings where id in (a, b, c) and capacity = 5 and end_at = pg_temp.at(d, '09:45')) <> 3 or pg_temp.told(a) <> '' then raise exception 'FAIL: size and length result'; end if;

  -- a new time, same person: a move for the client, office and tutor
  if not exists (select 1 from public.lesson_times(array[a, b, c], solo, tan, d, d, 60, 5) t where t.start_at = pg_temp.at(d, '09:00')) then raise exception 'FAIL: own lesson blocks its own time'; end if;
  if public.staff_change_lesson(array[a, b, c], solo, tan, pg_temp.at(d, '15:00'), 120, 5) <> 'moved' then raise exception 'FAIL: move all'; end if;
  if (select count(*) from bookings where id in (a, b, c) and start_at = pg_temp.at(d, '15:00') and end_at = pg_temp.at(d, '17:00') and capacity = 5) <> 3 then raise exception 'FAIL: move all result'; end if;
  if pg_temp.told(b) <> 'admin:booking_rescheduled:Tan parent:booking_rescheduled:- provider:booking_rescheduled:Tan' then raise exception 'FAIL: told %', pg_temp.told(b); end if;
  if exists (select 1 from public.lesson_times(array[a, b, c], solo, tan, d, d, 180, 5) t where t.start_at = pg_temp.at(d, '15:00')) then raise exception 'FAIL: a 3 hour lesson at 3pm ends after hours'; end if;

  -- another person: the old one loses it, the new one gets it
  perform pg_temp.forget();
  if public.staff_change_lesson(array[a, b, c], grp, lim, pg_temp.at(d, '15:00'), 60, 3) <> 'moved' then raise exception 'FAIL: change person'; end if;
  if (select count(*) from bookings where id in (a, b, c) and provider_id = lim and service_id = grp and capacity is null and not exclusive) <> 3 then raise exception 'FAIL: change person result'; end if;
  if pg_temp.told(a) <> 'admin:booking_rescheduled:Lim parent:booking_rescheduled:- provider:booking_cancelled:Tan provider:booking_created:Lim' then raise exception 'FAIL: told %', pg_temp.told(a); end if;

  -- levels
  update bookings set level = 'P5' where id = c;
  select booking_id into e from public.staff_book(wa, solo, tan, pg_temp.at(d + 1, '09:00'), 'Hal', '90000008');
  update bookings set level = 'P5' where id = e;
  if public.staff_change_lesson(array[e], sec, tan, pg_temp.at(d + 1, '09:00'), 60) <> 'not_eligible' then raise exception 'FAIL: level'; end if;
  -- merging into a group that has room takes that group's places; without room it is refused
  update bookings set level = '' where id = e;
  if public.staff_change_lesson(array[e], grp, lim, pg_temp.at(d, '15:00'), 60, 3) <> 'full' then raise exception 'FAIL: merge into a full group'; end if;
  if public.staff_change_lesson(array[a, b, c], grp, lim, pg_temp.at(d, '15:00'), 60, 4) <> 'changed' then raise exception 'FAIL: one more place'; end if;
  if public.staff_change_lesson(array[e], grp, lim, pg_temp.at(d, '15:00'), 60, 9) <> 'moved' then raise exception 'FAIL: merge'; end if;
  if (select capacity from bookings where id = e) is distinct from 4 then raise exception 'FAIL: merge places'; end if;
  -- down to one-to-one and overlap protection is back
  select booking_id into e from public.staff_book(wa, solo, tan, pg_temp.at(d + 2, '09:00'), 'Ivy', '90000009', p_capacity => 4);
  if public.staff_change_lesson(array[e], solo, tan, pg_temp.at(d + 2, '09:00'), 60, 1) <> 'changed' then raise exception 'FAIL: back to one-to-one'; end if;
  if not (select exclusive from bookings where id = e) or (select capacity from bookings where id = e) is not null then raise exception 'FAIL: one-to-one again'; end if;
  -- cancelled bookings can't be changed
  perform public.cancel_service_booking(e, false);
  if public.staff_change_lesson(array[e], solo, tan, pg_temp.at(d + 2, '10:00'), 60, 1) <> 'not_found' then raise exception 'FAIL: cancelled'; end if;
  -- a second one-to-one opened up, for the checks below
  perform public.staff_book(wa, solo, tan, pg_temp.at(d + 3, '09:00'), 'Jon', '90000010', p_capacity => 4);
  perform public.staff_book(wa, solo, lim, pg_temp.at(d + 3, '09:00'), 'Kim', '90000011');
end $$;

-- a tutor: their own lessons only, and not onto somebody else
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
do $$
declare solo uuid := '50000000-0000-0000-0000-000000000001'; tan uuid := '20000000-0000-0000-0000-0000000000a1'; lim uuid := '20000000-0000-0000-0000-0000000000a2'; d date := current_date + 17; mine uuid;
begin
  select id into mine from bookings where student_name = 'Jon';
  if public.staff_change_lesson(array[mine], solo, tan, pg_temp.at(d, '10:00'), 60, 4) <> 'moved' then raise exception 'FAIL: tutor moves own lesson'; end if;
  if pg_temp.told(mine) like '%provider:booking_rescheduled%' then raise exception 'FAIL: tutor told about their own change'; end if;
  if public.staff_change_lesson(array[mine], solo, tan, pg_temp.at(d, '09:00'), 60, 4) <> 'moved' then raise exception 'FAIL: tutor moves back'; end if;
  begin perform public.staff_change_lesson(array[mine], solo, lim, pg_temp.at(d, '10:00'), 60, 4); raise exception 'FAIL: tutor gave it away'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
create temp table ids as select id, student_name from public.bookings; -- only what the tutor may see
reset role;
insert into ids select id, student_name from public.bookings where student_name = 'Kim' and not exists (select 1 from ids where student_name = 'Kim');
grant select on ids to authenticated, anon;
set local role authenticated;
do $$
declare solo uuid := '50000000-0000-0000-0000-000000000001'; tan uuid := '20000000-0000-0000-0000-0000000000a1'; d date := current_date + 17; kim uuid := (select id from ids where student_name = 'Kim');
begin
  begin perform public.staff_change_lesson(array[kim], solo, tan, pg_temp.at(d, '10:00'), 60, 1); raise exception 'FAIL: tutor took a lesson'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.lesson_times(array[kim], solo, tan, d, d); raise exception 'FAIL: tutor read times for another lesson'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
-- another business: nothing
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1"}';
do $$
declare solo uuid := '50000000-0000-0000-0000-000000000001'; tan uuid := '20000000-0000-0000-0000-0000000000a1'; d date := current_date + 17; kim uuid := (select id from ids where student_name = 'Kim');
begin
  begin perform public.staff_change_lesson(array[kim], solo, tan, pg_temp.at(d, '10:00'), 60, 1); raise exception 'FAIL: other business'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
-- front desk may
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a3"}';
do $$
declare solo uuid := '50000000-0000-0000-0000-000000000001'; lim uuid := '20000000-0000-0000-0000-0000000000a2'; d date := current_date + 17; kim uuid := (select id from ids where student_name = 'Kim');
begin
  if public.staff_change_lesson(array[kim], solo, lim, pg_temp.at(d, '10:00'), 60, 2) <> 'moved' then raise exception 'FAIL: front desk'; end if;
end $$;
-- not signed in: refused
reset role;
set local role anon;
set local request.jwt.claims = '{}';
do $$
begin
  begin perform public.staff_change_lesson(array[gen_random_uuid()], gen_random_uuid(), gen_random_uuid(), now(), 60, 1); raise exception 'FAIL: anon'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
-- the bot and the booking page (no signed-in user): can't join a one-to-one lesson that staff opened up, can join a real group with room
reset role;
do $$
declare solo uuid := '50000000-0000-0000-0000-000000000001'; grp uuid := '50000000-0000-0000-0000-000000000002'; tan uuid := '20000000-0000-0000-0000-0000000000a1'; lim uuid := '20000000-0000-0000-0000-0000000000a2'; d date := current_date + 14; b uuid;
begin
  if pg_temp.free(solo, tan, d + 3, '09:00') then raise exception 'FAIL: customers can join a private lesson'; end if;
  if public.book_service(solo, tan, pg_temp.at(d + 3, '09:00'), 'Stranger', p_source => 'web') is not null then raise exception 'FAIL: stranger booked in'; end if;
  if pg_temp.free(grp, lim, d, '15:00') then raise exception 'FAIL: the group of 4 is full'; end if;
  if not pg_temp.free(grp, tan, d, '11:00') then raise exception 'FAIL: a group with room'; end if;
  b := public.book_service(grp, tan, pg_temp.at(d, '11:00'), 'Web person', p_source => 'web');
  if b is null then raise exception 'FAIL: joining a group'; end if;
end $$;
select 'PASS';
rollback;

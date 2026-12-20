-- front_desk_bookings: front desk can book, move and cancel in their own business; another business's front desk and a
-- tutor who does not own the lesson cannot. Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-0000000000a2', 'front-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000a3', 'tutor-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000b1', 'front-b@test.invalid');
insert into public.workspaces(id, name) values
  ('10000000-0000-0000-0000-00000000000a', 'A'), ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.members(workspace_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'front_desk'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3', 'provider'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'front_desk');
insert into public.providers(id, workspace_id, name, user_id) values
  ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'Other tutor', null),
  ('20000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-00000000000a', 'Tutor A', '00000000-0000-0000-0000-0000000000a3');
insert into public.services(id, workspace_id, name, duration_min) values
  ('50000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'Lesson', 60);
insert into public.provider_services(provider_id, service_id) values
  ('20000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a');
insert into public.availability_rules(workspace_id, provider_id, weekday, start_time, end_time)
  select '10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000a', d, '09:00', '21:00' from generate_series(0, 6) d;

-- free times a few days out, read before switching to the signed-in users
create temp table t as
  select start_at, row_number() over (order by start_at) as n
    from public.bookable_times('50000000-0000-0000-0000-00000000000a', current_date + 3, current_date + 10,
                               '20000000-0000-0000-0000-00000000000a')
   order by start_at limit 3;
grant select on t to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
create temp table made(id uuid);
do $$
declare b uuid; r text;
begin
  select booking_id into b from public.staff_book('10000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a',
    '20000000-0000-0000-0000-00000000000a', (select start_at from t where n = 1), 'Parent', '81110001', null, 'Kid');
  if b is null then raise exception 'FAIL: front desk could not book'; end if;
  r := public.reschedule_booking(b, (select start_at from t where n = 3), false)::text;
  if r ~ 'not_found' then raise exception 'FAIL: front desk could not move: %', r; end if;
  insert into made select id from public.bookings where status = 'confirmed';
end $$;

-- the other business's front desk and a tutor who does not own it get nowhere
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1"}';
do $$ begin
  perform public.cancel_service_booking((select id from made limit 1), false);
  raise exception 'FAIL: other business was allowed to cancel';
exception when others then
  if sqlerrm <> 'Not allowed' then raise; end if;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a3"}';
do $$ begin
  perform public.cancel_service_booking((select id from made limit 1), false);
  raise exception 'FAIL: other tutor was allowed to cancel';
exception when others then
  if sqlerrm <> 'Not allowed' then raise; end if;
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
do $$ declare r text; begin
  r := public.cancel_service_booking((select id from made limit 1), false)::text;
  if r = 'not_found' then raise exception 'FAIL: front desk could not cancel'; end if;
  if exists (select 1 from public.bookings where status = 'confirmed') then raise exception 'FAIL: still booked'; end if;
end $$;

reset role;
select 'PASS' as result;
rollback;

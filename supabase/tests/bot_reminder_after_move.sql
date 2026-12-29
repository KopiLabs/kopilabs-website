-- A moved lesson is reminded again: changing start_at deletes that booking's reminder claims and clears reminded,
-- so bot_due_reminder_targets lists its recipients for the new time; another booking's claims, an update that
-- doesn't change start_at, and the same start_at again all keep them. Rolls back; "PASS" = all held.
begin;
insert into public.workspaces(id, name) values ('10000000-0000-0000-0000-00000000000a', 'A');
insert into public.providers(id, workspace_id, name) values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 'P');
insert into public.services(id, workspace_id, name, duration_min) values
  ('50000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'Maths', 60);
insert into public.bookings(id, workspace_id, provider_id, service_id, student_name, start_at, end_at, reminded) values
  ('60000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-000000000001',
   '50000000-0000-0000-0000-00000000000a', 'Ben', now() + interval '20 hours', now() + interval '21 hours', '{24}'),
  ('60000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-000000000001',
   '50000000-0000-0000-0000-00000000000a', 'Amy', now() + interval '22 hours', now() + interval '23 hours', '{24}');
insert into public.reminder_claims(booking_id, hours, channel_id, chat_id) values
  ('60000000-0000-0000-0000-000000000001', 24, '70000000-0000-0000-0000-000000000001', '111'),
  ('60000000-0000-0000-0000-000000000001', 24, '70000000-0000-0000-0000-000000000001', '222'),
  ('60000000-0000-0000-0000-000000000002', 24, '70000000-0000-0000-0000-000000000001', '111');

do $$
declare ben uuid := '60000000-0000-0000-0000-000000000001'; amy uuid := '60000000-0000-0000-0000-000000000002';
begin
  -- Not a move: another column, or the same start: the claims and reminded stay.
  update public.bookings set student_name = 'Ben Tan' where id = ben;
  update public.bookings set start_at = start_at where id = ben;
  if (select count(*) from public.reminder_claims where booking_id = ben) <> 2 then raise exception 'FAIL: claims gone without a move'; end if;
  if (select reminded from public.bookings where id = ben) <> '{24}' then raise exception 'FAIL: reminded cleared without a move'; end if;
  -- A move: Ben's claims go and reminded is empty; Amy's stay.
  update public.bookings set start_at = start_at + interval '3 days', end_at = end_at + interval '3 days' where id = ben;
  if exists (select 1 from public.reminder_claims where booking_id = ben) then raise exception 'FAIL: claims kept after a move'; end if;
  if (select reminded from public.bookings where id = ben) <> '{}' then raise exception 'FAIL: reminded kept after a move'; end if;
  if (select count(*) from public.reminder_claims where booking_id = amy) <> 1 then raise exception 'FAIL: another booking''s claim gone'; end if;
  if (select reminded from public.bookings where id = amy) <> '{24}' then raise exception 'FAIL: another booking changed'; end if;
end $$;

-- Browser roles can't call the trigger function.
do $$ begin
  if has_function_privilege('anon', 'public._bot_reminders_follow_start()', 'execute')
     or has_function_privilege('authenticated', 'public._bot_reminders_follow_start()', 'execute') then
    raise exception 'FAIL: browser roles can execute it';
  end if;
end $$;

select 'PASS';
rollback;

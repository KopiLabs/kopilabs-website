-- One free trial per child across the bot, the front desk and the booking page: a child with the same name under the same phone number (any format)
-- cannot take a trial again on the booking page; a cancelled trial can be retaken; another child, another phone, another business and a
-- non-trial class are unaffected; and the booking never attaches to a parent on the bot (privacy). Rolls back; "PASS" = all held.
begin;
insert into public.workspaces(id, name, slug) values
  ('10000000-0000-0000-0000-0000000000c1', 'Trial A', 'trial-a'), ('10000000-0000-0000-0000-0000000000c2', 'Trial B', 'trial-b');
insert into public.providers(id, workspace_id, name) values
  ('20000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1', 'Tutor A'),
  ('20000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-0000000000c2', 'Tutor B');
insert into public.services(id, workspace_id, name, duration_min, is_trial) values
  ('50000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1', 'Trial class', 60, true),
  ('50000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000c1', 'Regular class', 60, false),
  ('50000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-0000000000c2', 'Trial class', 60, true);
insert into public.provider_services values
  ('20000000-0000-0000-0000-0000000000c1', '50000000-0000-0000-0000-0000000000c1'),
  ('20000000-0000-0000-0000-0000000000c1', '50000000-0000-0000-0000-0000000000d1'),
  ('20000000-0000-0000-0000-0000000000c2', '50000000-0000-0000-0000-0000000000c2');
insert into public.availability_rules(workspace_id, provider_id, weekday, start_time, end_time)
  select p.workspace_id, p.id, w, '09:00'::time, '12:00'::time from public.providers p cross join generate_series(0, 6) w
   where p.workspace_id in ('10000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c2');
-- a parent on the bot, whose child took the free trial through the bot
insert into public.contacts(id, workspace_id, kind, name, phone, channel, chat_id, consent_at) values
  ('30000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1', 'parent', 'Bot Mum', '+65 9222 0001', 'telegram', 'tg-c1', now());
insert into public.contacts(id, workspace_id, kind, name, parent_id) values
  ('30000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-0000000000c1', 'student', 'Little Bot', '30000000-0000-0000-0000-0000000000c1');
create function pg_temp.at(day date, t time) returns timestamptz language sql as $$ select (day + t) at time zone 'Asia/Singapore' $$;

set local role service_role;
select set_config('request.jwt.claims', '', true);
do $$
declare wa uuid := '10000000-0000-0000-0000-0000000000c1'; wb uuid := '10000000-0000-0000-0000-0000000000c2';
        sa uuid := '50000000-0000-0000-0000-0000000000c1'; sr uuid := '50000000-0000-0000-0000-0000000000d1'; sb uuid := '50000000-0000-0000-0000-0000000000c2';
        botp uuid := '30000000-0000-0000-0000-0000000000c1'; botk uuid := '30000000-0000-0000-0000-0000000000c2';
        d date := current_date + 20; r record; bk uuid;
begin
  bk := public.book_service(sa, '20000000-0000-0000-0000-0000000000c1', pg_temp.at(d, '09:00'), 'Little Bot', '', 'centre', botk, botp, null, 'bot');

  -- the same child and phone (typed another way, other letter case) cannot take the free trial again on the booking page
  begin perform * from public.web_book(wa, sa, pg_temp.at(d + 1, '09:00'), null, 'Bot Mum', '92220001', null, 'little bot', '', 'centre', true);
    raise exception 'FAIL: second free trial allowed through the booking page';
  exception when others then if sqlerrm <> 'Trial already used' then raise; end if; end;
  begin perform * from public.web_book(wa, sa, pg_temp.at(d + 1, '09:00'), null, 'Someone', '+65 9222-0001', null, ' Little Bot ', '', 'centre', true);
    raise exception 'FAIL: second free trial allowed with extra spaces';
  exception when others then if sqlerrm <> 'Trial already used' then raise; end if; end;
  if (select count(*) from public.contacts where workspace_id = wa and kind = 'student') <> 1 then raise exception 'FAIL: a refused trial left a child record'; end if;

  -- the privacy rule holds: a web booking by this phone for another child does not attach to the bot parent
  select * into r from public.web_book(wa, sa, pg_temp.at(d + 2, '09:00'), null, 'Bot Mum', '92220001', null, 'Second Kid', '', 'centre', true);
  if r.booking_id is null then raise exception 'FAIL: a different child could not book a trial'; end if;
  if (select parent_contact_id from public.bookings where id = r.booking_id) = botp then raise exception 'FAIL: web booking attached to a bot user'; end if;

  -- a regular (non-trial) class is not limited
  select * into r from public.web_book(wa, sr, pg_temp.at(d + 3, '09:00'), null, 'Bot Mum', '92220001', null, 'Little Bot', '', 'centre', true);
  if r.booking_id is null then raise exception 'FAIL: a regular class was refused'; end if;

  -- another phone with the same child name is a different family
  select * into r from public.web_book(wa, sa, pg_temp.at(d + 4, '09:00'), null, 'Other Mum', '93330001', null, 'Little Bot', '', 'centre', true);
  if r.booking_id is null then raise exception 'FAIL: a different family was refused'; end if;

  -- another business is unaffected
  select * into r from public.web_book(wb, sb, pg_temp.at(d, '09:00'), null, 'Bot Mum', '92220001', null, 'Little Bot', '', 'centre', true);
  if r.booking_id is null then raise exception 'FAIL: another business was refused'; end if;

  -- a cancelled trial can be taken again
  perform public.cancel_service_booking(bk, false, 'staff');
  select * into r from public.web_book(wa, sa, pg_temp.at(d + 5, '09:00'), null, 'Bot Mum', '92220001', null, 'Little Bot', '', 'centre', true);
  if r.booking_id is null then raise exception 'FAIL: a cancelled trial could not be retaken'; end if;
  -- and now that one counts
  begin perform * from public.web_book(wa, sa, pg_temp.at(d + 6, '09:00'), null, 'Bot Mum', '92220001', null, 'Little Bot', '', 'centre', true);
    raise exception 'FAIL: retaken trial not counted';
  exception when others then if sqlerrm <> 'Trial already used' then raise; end if; end;
end $$;
reset role;
select 'PASS';
rollback;

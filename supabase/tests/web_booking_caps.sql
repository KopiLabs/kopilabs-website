-- web_book caps: one phone number cannot hold more than 8 upcoming web bookings or make more than 5 in an hour at one business;
-- a business takes at most 60 web bookings and 60 new web customers an hour; other phones, other businesses and older bookings are not
-- affected; the bot's own booking function is not limited by these. Rolls back; "PASS" = all held.
begin;
insert into public.workspaces(id, name, slug) values
  ('10000000-0000-0000-0000-00000000000a', 'Caps A', 'caps-a'), ('10000000-0000-0000-0000-00000000000b', 'Caps B', 'caps-b');
insert into public.providers(id, workspace_id, name) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'Tutor 1'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'Tutor 2'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'Tutor B');
insert into public.services(id, workspace_id, name, duration_min) values
  ('50000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'Class', 60),
  ('50000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 'Class', 60);
insert into public.provider_services values
  ('20000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-00000000000a'),
  ('20000000-0000-0000-0000-0000000000a2', '50000000-0000-0000-0000-00000000000a'),
  ('20000000-0000-0000-0000-0000000000b1', '50000000-0000-0000-0000-00000000000b');
insert into public.availability_rules(workspace_id, provider_id, weekday, start_time, end_time)
  select p.workspace_id, p.id, w, '09:00'::time, '12:00'::time from public.providers p cross join generate_series(0, 6) w;
create function pg_temp.at(day date, t time) returns timestamptz language sql as $$ select (day + t) at time zone 'Asia/Singapore' $$;
create temp table out(k text primary key, v text);
grant all on out to service_role;

set local role service_role;
select set_config('request.jwt.claims', '', true);
do $$
declare wa uuid := '10000000-0000-0000-0000-00000000000a'; wb uuid := '10000000-0000-0000-0000-00000000000b';
        sa uuid := '50000000-0000-0000-0000-00000000000a'; sb uuid := '50000000-0000-0000-0000-00000000000b';
        d date := current_date + 20; i int; r record; msg text;
begin
  -- one phone: five bookings in an hour are fine
  for i in 0..4 loop
    select * into r from public.web_book(wa, sa, pg_temp.at(d + i, '09:00'), null, 'Mdm Cap', '91110001', null, 'Kid', '', 'centre', true);
    if r.booking_id is null then raise exception 'FAIL: booking % was refused', i; end if;
  end loop;
  -- the sixth in the same hour is refused with the message a visitor can read
  begin perform * from public.web_book(wa, sa, pg_temp.at(d + 5, '09:00'), null, 'Mdm Cap', '91110001', null, 'Kid', '', 'centre', true); raise exception 'FAIL: sixth booking in an hour allowed';
  exception when others then if sqlerrm not like 'Too many bookings from this number%' then raise; end if; end;
  -- the same phone typed another way is the same person
  begin perform * from public.web_book(wa, sa, pg_temp.at(d + 5, '10:00'), null, 'Mdm Cap', '+65 9111-0001', null, 'Kid', '', 'centre', true); raise exception 'FAIL: reformatted phone got round the cap';
  exception when others then if sqlerrm not like 'Too many bookings from this number%' then raise; end if; end;
  -- another phone, and the same phone at another business, are not affected
  select * into r from public.web_book(wa, sa, pg_temp.at(d + 6, '09:00'), null, 'Mr Other', '91110002', null, 'Kid2', '', 'centre', true);
  if r.booking_id is null then raise exception 'FAIL: another phone was refused'; end if;
  select * into r from public.web_book(wb, sb, pg_temp.at(d, '09:00'), null, 'Mdm Cap', '91110001', null, 'Kid', '', 'centre', true);
  if r.booking_id is null then raise exception 'FAIL: same phone at another business was refused'; end if;
end $$;

-- time passes: those five were made two hours ago
reset role;
update public.bookings set created_at = now() - interval '2 hours' where workspace_id = '10000000-0000-0000-0000-00000000000a';
set local role service_role;
do $$
declare wa uuid := '10000000-0000-0000-0000-00000000000a'; sa uuid := '50000000-0000-0000-0000-00000000000a'; d date := current_date + 20; i int; r record;
begin
  -- the phone holds 5 upcoming; three more are allowed (8), the ninth is not
  for i in 0..2 loop
    select * into r from public.web_book(wa, sa, pg_temp.at(d + 10 + i, '09:00'), null, 'Mdm Cap', '91110001', null, 'Kid', '', 'centre', true);
    if r.booking_id is null then raise exception 'FAIL: booking % up to eight was refused', i; end if;
  end loop;
  begin perform * from public.web_book(wa, sa, pg_temp.at(d + 14, '09:00'), null, 'Mdm Cap', '91110001', null, 'Kid', '', 'centre', true); raise exception 'FAIL: ninth upcoming booking allowed';
  exception when others then if sqlerrm not like 'Too many bookings from this number%' then raise; end if; end;
  -- cancelled bookings do not count as upcoming
  update public.bookings b set status = 'cancelled' from public.contacts c
   where c.id = b.parent_contact_id and c.phone_key = '91110001' and b.workspace_id = wa and b.created_at < now() - interval '1 hour' and b.start_at < pg_temp.at(d + 3, '23:00');
  select * into r from public.web_book(wa, sa, pg_temp.at(d + 14, '09:00'), null, 'Mdm Cap', '91110001', null, 'Kid', '', 'centre', true);
  if r.booking_id is null then raise exception 'FAIL: cancelled bookings still counted'; end if;
end $$;

-- a flood at one business: 60 web bookings in the last hour switches web booking off for it, for that hour
reset role;
insert into public.contacts(id, workspace_id, kind, name, phone, channel) select gen_random_uuid(), '10000000-0000-0000-0000-00000000000a', 'parent', 'Flood '||g, '8000'||lpad(g::text,4,'0'), 'web' from generate_series(1, 60) g;
insert into public.bookings(workspace_id, parent_contact_id, student_name, level, mode, status, source, start_at, end_at, exclusive, created_at)
  select c.workspace_id, c.id, 'Flood', '', 'centre', 'cancelled', 'web', now() + interval '40 days', now() + interval '40 days 1 hour', false, now() from public.contacts c where c.name like 'Flood %';
set local role service_role;
do $$
declare wa uuid := '10000000-0000-0000-0000-00000000000a'; wb uuid := '10000000-0000-0000-0000-00000000000b';
        sa uuid := '50000000-0000-0000-0000-00000000000a'; sb uuid := '50000000-0000-0000-0000-00000000000b'; d date := current_date + 20; r record;
begin
  begin perform * from public.web_book(wa, sa, pg_temp.at(d + 20, '09:00'), null, 'Mdm New', '91110099', null, 'Kid', '', 'centre', true); raise exception 'FAIL: booking allowed during a flood';
  exception when others then if sqlerrm not like 'Online booking is busy right now%' then raise; end if; end;
  select * into r from public.web_book(wb, sb, pg_temp.at(d + 20, '09:00'), null, 'Mdm New', '91110099', null, 'Kid', '', 'centre', true);
  if r.booking_id is null then raise exception 'FAIL: another business was switched off by the flood'; end if;
end $$;
-- an hour later the business is open again
reset role;
update public.bookings set created_at = now() - interval '2 hours' where workspace_id = '10000000-0000-0000-0000-00000000000a';
update public.contacts set created_at = now() - interval '2 hours' where workspace_id = '10000000-0000-0000-0000-00000000000a';
set local role service_role;
do $$
declare wa uuid := '10000000-0000-0000-0000-00000000000a'; sa uuid := '50000000-0000-0000-0000-00000000000a'; d date := current_date + 20; r record;
begin
  select * into r from public.web_book(wa, sa, pg_temp.at(d + 21, '09:00'), null, 'Mdm New', '91110098', null, 'Kid', '', 'centre', true);
  if r.booking_id is null then raise exception 'FAIL: business still closed an hour later'; end if;
end $$;

-- a flood of made-up customers (no bookings) is stopped too
reset role;
delete from public.bookings where workspace_id = '10000000-0000-0000-0000-00000000000a' and source = 'web' and student_name = 'Flood';
insert into public.contacts(workspace_id, kind, name, phone, channel) select '10000000-0000-0000-0000-00000000000a', 'parent', 'Fake '||g, '7000'||lpad(g::text,4,'0'), 'web' from generate_series(1, 60) g;
set local role service_role;
do $$
declare wa uuid := '10000000-0000-0000-0000-00000000000a'; sa uuid := '50000000-0000-0000-0000-00000000000a'; d date := current_date + 20; r record;
begin
  begin perform * from public.web_book(wa, sa, pg_temp.at(d + 22, '09:00'), null, 'Mdm New', '91110077', null, 'Kid', '', 'centre', true); raise exception 'FAIL: new customer allowed during a made-up customer flood';
  exception when others then if sqlerrm not like 'Online booking is busy right now%' then raise; end if; end;
  -- an existing customer can still book
  select * into r from public.web_book(wa, sa, pg_temp.at(d + 22, '09:00'), null, 'Mdm Cap', '91110001', null, 'Kid', '', 'centre', true);
  if r.booking_id is null then raise exception 'FAIL: an existing customer was blocked by the customer flood limit'; end if;
end $$;
select 'PASS';
rollback;

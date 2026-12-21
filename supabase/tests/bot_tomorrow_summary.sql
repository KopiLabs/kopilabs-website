-- bot_due_tomorrow_summaries: tomorrow's lessons the evening before (default 20:00), once, per audience; marking tomorrow
-- also keeps the next morning's daily summary quiet; the bot only. Rolls back; "PASS" means all held.
begin;
insert into public.workspaces(id, name) values
  ('10000000-0000-0000-0000-00000000000a', 'A'),
  ('10000000-0000-0000-0000-00000000000b', 'B');
update public.workspaces set settings = settings || '{"tomorrow_summary_time":"23:00"}' where id = '10000000-0000-0000-0000-00000000000b';
insert into public.providers(id, workspace_id, name) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'Tutor One'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'Tutor Two'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'B Tutor');
insert into public.services(id, workspace_id, name, duration_min) values
  ('50000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'Lesson', 60),
  ('50000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 'B Lesson', 60);
insert into public.channels(id, workspace_id, type, external_id) values ('30000000-0000-0000-0000-000000000009', null, 'telegram', '900');
insert into public.chat_links(channel_id, chat_id, workspace_id, role, is_current, provider_id) values
  ('30000000-0000-0000-0000-000000000009', 'adm',  '10000000-0000-0000-0000-00000000000a', 'admin', true, null),
  ('30000000-0000-0000-0000-000000000009', 'tut',  '10000000-0000-0000-0000-00000000000a', 'tutor', true, '20000000-0000-0000-0000-0000000000a1'),
  ('30000000-0000-0000-0000-000000000009', 'tut2', '10000000-0000-0000-0000-00000000000a', 'tutor', true, '20000000-0000-0000-0000-0000000000a2'),
  ('30000000-0000-0000-0000-000000000009', 'badm', '10000000-0000-0000-0000-00000000000b', 'admin', true, null);

create function pg_temp.bk(ws uuid, svc uuid, prov uuid, st timestamptz, stat text default 'confirmed') returns uuid language sql as $$
  insert into public.bookings(workspace_id, provider_id, service_id, student_name, start_at, end_at, status)
  values (ws, prov, svc, 'Ethan', st, st + interval '1 hour', stat)
  returning id $$;

set local role service_role;
select set_config('request.jwt.claims', '', true);
do $$
declare wa uuid := '10000000-0000-0000-0000-00000000000a'; wb uuid := '10000000-0000-0000-0000-00000000000b';
        sa uuid := '50000000-0000-0000-0000-00000000000a'; sb uuid := '50000000-0000-0000-0000-00000000000b';
        t1 uuid := '20000000-0000-0000-0000-0000000000a1'; t2 uuid := '20000000-0000-0000-0000-0000000000a2';
        tb uuid := '20000000-0000-0000-0000-0000000000b1';
        d0 date := current_date + 20; d1 date := current_date + 21; r record;
        before8 timestamptz := (d0 + time '19:30') at time zone 'Asia/Singapore';
        after8  timestamptz := (d0 + time '20:30') at time zone 'Asia/Singapore';
        morning timestamptz := (d1 + time '08:30') at time zone 'Asia/Singapore';
begin
  perform pg_temp.bk(wa, sa, t1, (d1 + time '15:00') at time zone 'Asia/Singapore');
  perform pg_temp.bk(wa, sa, t1, (d1 + time '10:00') at time zone 'Asia/Singapore');
  perform pg_temp.bk(wa, sa, t2, (d1 + time '12:00') at time zone 'Asia/Singapore', 'cancelled');   -- cancelled: left out
  perform pg_temp.bk(wa, sa, t2, (d0 + time '21:00') at time zone 'Asia/Singapore');                -- today, not tomorrow
  perform pg_temp.bk(wb, sb, tb, (d1 + time '11:00') at time zone 'Asia/Singapore');                -- another business
  insert into public.leads(workspace_id, parent_name, stage, source) values (wa, 'L1', 'new', 'manual'), (wa, 'L2', 'lost', 'manual');

  if exists (select 1 from public.bot_due_tomorrow_summaries(before8) where workspace_id = wa) then raise exception 'FAIL: due before 20:00'; end if;
  if exists (select 1 from public.bot_due_tomorrow_summaries(after8) where workspace_id = wb) then raise exception 'FAIL: other business time ignored'; end if;

  select * into r from public.bot_due_tomorrow_summaries(after8) where workspace_id = wa and audience = 'admin';
  if r.chat_id <> 'adm' or r.day <> d1 or jsonb_array_length(r.lessons) <> 2 or r.new_leads <> 1 then raise exception 'FAIL: admin row'; end if;
  if (r.lessons->0->>'start_at')::timestamptz > (r.lessons->1->>'start_at')::timestamptz then raise exception 'FAIL: lessons order'; end if;
  if exists (select 1 from jsonb_array_elements(r.lessons) e where e->>'service' <> 'Lesson') then raise exception 'FAIL: another business lesson'; end if;
  select * into r from public.bot_due_tomorrow_summaries(after8) where workspace_id = wa and audience = 'provider';
  if r.chat_id <> 'tut' or r.provider_id <> t1 or jsonb_array_length(r.lessons) <> 2 then raise exception 'FAIL: tutor row'; end if;
  if exists (select 1 from public.bot_due_tomorrow_summaries(after8) where chat_id = 'tut2') then raise exception 'FAIL: tutor with no lessons tomorrow'; end if;
  if (select count(*) from public.bot_due_tomorrow_summaries(after8) where workspace_id = wa) <> 2 then raise exception 'FAIL: row count'; end if;

  -- an empty tomorrow: the admin still hears ("No lessons tomorrow"), no tutor row
  select * into r from public.bot_due_tomorrow_summaries(after8 + interval '5 days') where workspace_id = wa and audience = 'admin';
  if r.chat_id is null or jsonb_array_length(r.lessons) <> 0 then raise exception 'FAIL: empty day admin'; end if;
  if exists (select 1 from public.bot_due_tomorrow_summaries(after8 + interval '5 days') where workspace_id = wa and audience = 'provider')
    then raise exception 'FAIL: empty day tutor'; end if;

  -- once: marked for tomorrow, then quiet that evening, and the next morning's "today" summary is quiet too
  if not exists (select 1 from public.bot_due_daily_summaries(morning) where workspace_id = wa) then raise exception 'FAIL: morning fallback not due before marking'; end if;
  perform public.bot_mark_summary_sent(wa, d1);
  if exists (select 1 from public.bot_due_tomorrow_summaries(after8) where workspace_id = wa) then raise exception 'FAIL: sent twice'; end if;
  if exists (select 1 from public.bot_due_daily_summaries(morning) where workspace_id = wa) then raise exception 'FAIL: morning not quiet after the evening one'; end if;
  if not exists (select 1 from public.bot_due_tomorrow_summaries(after8 + interval '1 day') where workspace_id = wa) then raise exception 'FAIL: next evening not due'; end if;
end $$;
reset role;

-- the bot only
do $$ begin
  if has_function_privilege('anon', 'public.bot_due_tomorrow_summaries(timestamptz)', 'execute')
     or has_function_privilege('authenticated', 'public.bot_due_tomorrow_summaries(timestamptz)', 'execute')
     or not has_function_privilege('service_role', 'public.bot_due_tomorrow_summaries(timestamptz)', 'execute')
    then raise exception 'FAIL: grants'; end if;
end $$;

select 'PASS' as result;
rollback;

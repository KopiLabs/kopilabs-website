-- inbox_retention: inbox_retention_sweep deletes a chat's messages (up to when it closed) and its staff_threads row
-- 12 months after the chat closed, and nothing else: not a chat closed less than 12 months ago, not an open or
-- reopened one, not messages written after the close, not a parent with no chat row, and nothing of another business
-- (one has a row and messages for the same contact id). A parent who asked again later loses the earlier chat's
-- messages 12 months after IT closed (review 23 Dec), and keeps the new chat's. A second run deletes nothing. The daily cron job is there,
-- and browser roles can't call it. Rolls back; "PASS" = all held.
begin;
insert into public.workspaces(id, name) values
  ('10000000-0000-0000-0000-00000000000a', 'A'),
  ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.contacts(id, workspace_id, kind, name) values
  ('a0000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'parent', 'closed 13 months ago'),
  ('a0000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'parent', 'closed 11 months ago'),
  ('a0000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-00000000000a', 'parent', 'open, 13 months old'),
  ('a0000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-00000000000a', 'parent', 'reopened'),
  ('a0000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-00000000000a', 'parent', 'wrote after the close'),
  ('a0000000-0000-0000-0000-0000000000a6', '10000000-0000-0000-0000-00000000000a', 'parent', 'no chat row'),
  ('a0000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-00000000000a', 'parent', 'a day short'),
  ('a0000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-00000000000a', 'parent', 'a day over'),
  ('a0000000-0000-0000-0000-0000000000a9', '10000000-0000-0000-0000-00000000000a', 'parent', 'asked again'),
  ('b0000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'parent', 'B, closed last month');

do $$
declare wa uuid := '10000000-0000-0000-0000-00000000000a'; wb uuid := '10000000-0000-0000-0000-00000000000b';
        a1 uuid := 'a0000000-0000-0000-0000-0000000000a1'; a2 uuid := 'a0000000-0000-0000-0000-0000000000a2';
        a3 uuid := 'a0000000-0000-0000-0000-0000000000a3'; a4 uuid := 'a0000000-0000-0000-0000-0000000000a4';
        a5 uuid := 'a0000000-0000-0000-0000-0000000000a5'; a6 uuid := 'a0000000-0000-0000-0000-0000000000a6';
        a7 uuid := 'a0000000-0000-0000-0000-0000000000a7'; a8 uuid := 'a0000000-0000-0000-0000-0000000000a8';
        a9 uuid := 'a0000000-0000-0000-0000-0000000000a9';
        b1 uuid := 'b0000000-0000-0000-0000-0000000000b1';
        y interval := interval '12 months'; n int; b_msgs int; b_threads int; job record; f text; r text;
begin
  insert into staff_threads(workspace_id, contact_id, status, reason, handed_off_at, closed_at, closed_by) values
    (wa, a1, 'bot',   'button',      now() - y - interval '2 months', now() - y - interval '1 month', 'parent'),
    (wa, a2, 'bot',   'button',      now() - y - interval '1 month',  now() - interval '11 months',   'staff:-500'),
    (wa, a3, 'staff', 'late_change', now() - y - interval '1 month',  null,                           null),
    (wa, a4, 'bot',   'button',      now() - y - interval '3 months',  now() - y - interval '1 month', 'parent'),
    (wa, a9, 'bot',   'button',      now() - y - interval '3 months',  now() - y - interval '1 month', 'parent'),
    (wa, a5, 'bot',   'button',      now() - y - interval '2 months', now() - y - interval '1 month', 'parent'),
    (wa, a7, 'bot',   'button',      now() - y - interval '1 month',  now() - y + interval '1 day',   'parent'),
    (wa, a8, 'bot',   'button',      now() - y - interval '1 month',  now() - y - interval '1 day',   'parent'),
    (wb, b1, 'bot',   'button',      now() - interval '2 months',     now() - interval '1 month',     'parent'),
    -- another business, the same contact id as A's 13-month-old chat, closed last month
    (wb, a1, 'bot',   'button',      now() - interval '2 months',     now() - interval '1 month',     'parent');
  insert into messages(workspace_id, contact_id, direction, body, created_at) values
    (wa, a1, 'in',  'old question',            now() - y - interval '2 months'),   -- goes
    (wa, a1, 'out', 'old answer',              now() - y - interval '1 month'),    -- goes (written as it closed)
    (wa, a2, 'in',  'written 12.5 months ago', now() - y - interval '15 days'),    -- stays: closed 11 months ago
    (wa, a3, 'in',  'open chat',               now() - y - interval '1 month'),    -- stays: open
    (wa, a4, 'in',  'before the reopen',       now() - y - interval '2 months'),   -- stays: reopened
    (wa, a5, 'in',  'before the close',        now() - y - interval '2 months'),   -- goes
    (wa, a9, 'in',  'the first chat',          now() - y - interval '2 months'),   -- goes: its chat closed 13 months ago
    (wa, a9, 'in',  'the second chat',         now() - interval '6 months'),       -- stays: that one closed 5 months ago
    (wa, a5, 'in',  'after the close',         now() - interval '1 month'),        -- stays: written after it closed
    (wa, a5, 'in',  'long after, still old',   now() - y - interval '10 days'),    -- goes: after the close, 12 months old
    (wa, a6, 'in',  'no chat row',             now() - y - interval '2 months'),   -- goes: 12 months old, in no chat
    (wa, a6, 'in',  'no chat row, recent',     now() - interval '2 months'),       -- stays
    (wa, a7, 'in',  'a day short',             now() - y - interval '1 month'),    -- stays
    (wa, a8, 'in',  'a day over',              now() - y - interval '1 month'),    -- goes
    (wb, b1, 'in',  'B recent',                now() - interval '2 months'),       -- stays
    (wb, a1, 'in',  'B, same contact id',      now() - y - interval '2 months');   -- stays: B's chat closed last month
  -- a4 reopened yesterday (as staff_reopen_chat: a handover, then when it first began)
  update staff_threads set status = 'staff', handed_off_at = now() - interval '1 day', closed_at = null, closed_by = null
   where workspace_id = wa and contact_id = a4;
  update staff_threads set chat_began_at = now() - y - interval '3 months' where workspace_id = wa and contact_id = a4;
  -- a9 asked again 6 months ago (a new handover on the same row), and that chat closed 5 months ago
  update staff_threads set status = 'staff', handed_off_at = now() - interval '6 months', closed_at = null, closed_by = null
   where workspace_id = wa and contact_id = a9;
  update staff_threads set status = 'bot', closed_at = now() - interval '5 months', closed_by = 'parent'
   where workspace_id = wa and contact_id = a9;
  select count(*) into b_msgs from messages where workspace_id = wb;
  select count(*) into b_threads from staff_threads where workspace_id = wb;

  n := public.inbox_retention_sweep();
  if n <> 7 then raise exception 'FAIL: the sweep deleted % messages, not 7', n; end if;
  if exists (select 1 from messages where workspace_id = wa and contact_id = a9 and body = 'the first chat') then
    raise exception 'FAIL: asking again kept the earlier chat past 12 months'; end if;
  if not exists (select 1 from messages where workspace_id = wa and contact_id = a9 and body = 'the second chat')
     or not exists (select 1 from staff_threads where workspace_id = wa and contact_id = a9) then
    raise exception 'FAIL: the second chat (closed 5 months ago) was swept'; end if;

  -- what went
  if exists (select 1 from messages where workspace_id = wa and contact_id in (a1, a8)) then
    raise exception 'FAIL: a chat closed over 12 months ago kept its messages'; end if;
  if exists (select 1 from messages where workspace_id = wa and contact_id = a5 and body = 'before the close') then
    raise exception 'FAIL: a message written before an old close stayed'; end if;
  if exists (select 1 from staff_threads where workspace_id = wa and contact_id in (a1, a5, a8)) then
    raise exception 'FAIL: an old closed chat kept its staff_threads row'; end if;

  -- what stayed
  if (select count(*) from messages where workspace_id = wa and contact_id = a2) <> 1 then
    raise exception 'FAIL: a chat closed 11 months ago lost a message (written over 12 months ago)'; end if;
  if (select count(*) from messages where workspace_id = wa and contact_id = a3) <> 1
     or not exists (select 1 from staff_threads where workspace_id = wa and contact_id = a3) then
    raise exception 'FAIL: an open chat was swept'; end if;
  if (select count(*) from messages where workspace_id = wa and contact_id = a4) <> 1
     or not exists (select 1 from staff_threads where workspace_id = wa and contact_id = a4) then
    raise exception 'FAIL: a reopened chat was swept (its last close is over 12 months ago)'; end if;
  if not exists (select 1 from messages where workspace_id = wa and contact_id = a5 and body = 'after the close') then
    raise exception 'FAIL: a message written after the close went'; end if;
  if exists (select 1 from messages where workspace_id = wa and contact_id = a6 and body = 'no chat row')
     or exists (select 1 from messages where workspace_id = wa and contact_id = a5 and body = 'long after, still old') then
    raise exception 'FAIL: a 12-month-old message in no chat was kept (review 23 Dec)'; end if;
  if not exists (select 1 from messages where workspace_id = wa and contact_id = a6 and body = 'no chat row, recent') then
    raise exception 'FAIL: a recent message with no chat row went'; end if;
  if not exists (select 1 from messages where workspace_id = wa and contact_id = a7)
     or not exists (select 1 from staff_threads where workspace_id = wa and contact_id = a7) then
    raise exception 'FAIL: a chat closed a day short of 12 months was swept'; end if;
  if (select count(*) from contacts where workspace_id = wa) <> 9 then
    raise exception 'FAIL: the sweep deleted a contact'; end if;

  -- the other business: untouched, also where it shares A's contact id
  if (select count(*) from messages where workspace_id = wb) <> b_msgs
     or (select count(*) from staff_threads where workspace_id = wb) <> b_threads then
    raise exception 'FAIL: the other business lost data'; end if;
  if not exists (select 1 from messages where workspace_id = wb and contact_id = a1) then
    raise exception 'FAIL: the other business lost a message of its own chat with the same contact id'; end if;

  -- again: nothing left to delete
  n := public.inbox_retention_sweep();
  if n <> 0 then raise exception 'FAIL: a second run deleted % messages', n; end if;

  -- the daily job
  select * into job from cron.job where jobname = 'kopi-bot-inbox-retention';
  if job is null or job.schedule <> '15 19 * * *' or job.command <> 'select public.inbox_retention_sweep()' then
    raise exception 'FAIL: the daily cron job is missing or wrong'; end if;

  -- service role only
  f := 'public.inbox_retention_sweep()';
  foreach r in array array['anon', 'authenticated'] loop
    if has_function_privilege(r, f, 'execute') then raise exception 'FAIL: % can call %', r, f; end if;
    if has_function_privilege(r, 'public._inbox_chat_closed()', 'execute') then raise exception 'FAIL: % can run the trigger function', r; end if;
    if has_table_privilege(r, 'public.inbox_chat_ends', 'select') then raise exception 'FAIL: % can read inbox_chat_ends', r; end if;
  end loop;
  if not has_function_privilege('service_role', f, 'execute') then raise exception 'FAIL: service_role cannot call %', f; end if;
end $$;

select 'PASS' as result;
rollback;

-- The Inbox (kopilabs-website#51, chats.ts): staff_send_reply, staff_close_chat, bot_parent_wrote, staff_keep_open,
-- staff_reopen_chat, staff_set_inbox_keep_days, inbox_finish_handovers, bot_inbox_finishing, bot_mark_notification_failed,
-- inbox_is_bye.
-- Owner, admin and front desk can send, finish, keep open and reopen; a provider, another business's owner, anon and the
-- bot's service role (no login) can't; every refusal has its hint; one send = one 'out' message + one 'staff_reply'
-- notification + the chat taken; someone else's chat needs p_take_over. "Finished" starts a 600 s countdown (one
-- 'chat_closed' to the customer; a second press is false); a reply from staff, or the customer writing
-- (bot_parent_wrote), keeps the chat with staff; their goodbye after a staff reply starts the same countdown (the rule
-- gives the same answers as chats.ts isBye); Keep open stops it for good; when it ends the bot takes over (one 'resumed'
-- or 'parent_ended' event, one pair of 'chat_handed_back' notices); an old timer never closes a newer chat; a closed chat
-- can be reopened and keeps its earlier messages (chat_began_at), and a new handover is a new chat; only owners and admins
-- set how long closed chats show; front desk can read what the Inbox shows.
-- Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000a2', 'admin-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000a3', 'desk-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000a4', 'tutor-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner-b@test.invalid');
insert into public.workspaces(id, name) values
  ('10000000-0000-0000-0000-00000000000a', 'A'),
  ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.members(workspace_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'admin'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3', 'front_desk'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a4', 'provider'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'owner');
-- the admin is also a tutor (so replies carry her name); the provider member has his own tutor row
insert into public.providers(id, workspace_id, name, user_id) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', ' Ms Tan ', '00000000-0000-0000-0000-0000000000a2'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'Mr Lim', '00000000-0000-0000-0000-0000000000a4');
insert into public.contacts(id, workspace_id, kind, name) values
  ('30000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mrs Lee'),    -- with staff
  ('30000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mr Ong'),     -- back with the bot
  ('30000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mdm Goh'),    -- never asked
  ('30000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mr Ng'),      -- writes in the grace period
  ('30000000-0000-0000-0000-0000000000a6', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mrs Teo'),    -- ends it, asks again
  ('30000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mr Lim'),     -- says ok thanks
  ('30000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mdm Tay'),    -- kept open
  ('30000000-0000-0000-0000-0000000000a9', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mrs Koh'),    -- closed, reopened
  ('30000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'parent', 'Mrs Lee (B)');
insert into public.contacts(id, workspace_id, kind, name, parent_id) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'student', 'Ben', '30000000-0000-0000-0000-0000000000a1');
insert into public.staff_threads(workspace_id, contact_id, status, reason, handed_off_at) values
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1', 'staff', 'button', now()),
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a2', 'bot', 'button', now() - interval '1 day'),
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a5', 'staff', 'button', now()),
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a6', 'staff', 'button', now() - interval '1 hour'),
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a7', 'staff', 'button', now() - interval '10 minutes'),
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a8', 'staff', 'button', now() - interval '10 minutes'),
  ('10000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-0000000000b1', 'staff', 'button', now());
insert into public.staff_threads(workspace_id, contact_id, status, reason, handed_off_at, closed_at, closed_by, bot_data) values
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a9', 'bot', 'button', now() - interval '2 days',
   now() - interval '2 days' + interval '1 hour', 'staff:7001', '{"parent_chat": 119}');

-- Runs one call as the current role: 'ok', 'denied' (no execute right) or the refusal's hint.
create function public._t_inbox(q text) returns text language plpgsql as $$
declare h text; s text;
begin
  execute q;
  return 'ok';
exception when others then
  get stacked diagnostics h = pg_exception_hint, s = returned_sqlstate;
  return case when s = '42501' then 'denied' else coalesce(nullif(h, ''), 'no hint: ' || sqlerrm) end;
end $$;

-- 1. The owner: refusals first (nothing written), then one reply.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare r text; c text := 'select * from public.staff_send_reply(''10000000-0000-0000-0000-00000000000a'', ';
begin
  r := public._t_inbox(c || '''40000000-0000-0000-0000-0000000000a1'', ''hi'')');   -- a student
  if r <> 'unknown_contact' then raise exception 'FAIL: student: %', r; end if;
  r := public._t_inbox(c || '''30000000-0000-0000-0000-0000000000b1'', ''hi'')');   -- B's customer through A
  if r <> 'unknown_contact' then raise exception 'FAIL: B''s customer: %', r; end if;
  r := public._t_inbox(c || '''' || gen_random_uuid() || ''', ''hi'')');
  if r <> 'unknown_contact' then raise exception 'FAIL: unknown id: %', r; end if;
  r := public._t_inbox(c || '''30000000-0000-0000-0000-0000000000a1'', '''')');
  if r <> 'bad_body' then raise exception 'FAIL: empty: %', r; end if;
  r := public._t_inbox(c || '''30000000-0000-0000-0000-0000000000a1'', ''   '')');
  if r <> 'bad_body' then raise exception 'FAIL: spaces: %', r; end if;
  r := public._t_inbox(c || '''30000000-0000-0000-0000-0000000000a1'', null)');
  if r <> 'bad_body' then raise exception 'FAIL: null: %', r; end if;
  r := public._t_inbox(c || '''30000000-0000-0000-0000-0000000000a1'', repeat(''x'', 2001))');
  if r <> 'bad_body' then raise exception 'FAIL: 2001 characters: %', r; end if;
  r := public._t_inbox(c || '''30000000-0000-0000-0000-0000000000a2'', ''hi'')');   -- back with the bot
  if r <> 'chat_ended' then raise exception 'FAIL: closed chat: %', r; end if;
  r := public._t_inbox(c || '''30000000-0000-0000-0000-0000000000a3'', ''hi'')');   -- never asked
  if r <> 'chat_ended' then raise exception 'FAIL: no chat: %', r; end if;
  r := public._t_inbox('select * from public.staff_send_reply(''10000000-0000-0000-0000-00000000000b'', ''30000000-0000-0000-0000-0000000000b1'', ''hi'')');
  if r <> 'not_allowed' then raise exception 'FAIL: A''s owner in B: %', r; end if;
  r := public._t_inbox('select public.staff_close_chat(''10000000-0000-0000-0000-00000000000b'', ''30000000-0000-0000-0000-0000000000b1'')');
  if r <> 'not_allowed' then raise exception 'FAIL: A''s owner closed B''s chat: %', r; end if;
  -- the one reply
  if (select count(*) from public.staff_send_reply('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1',
        '  Yes, there is parking at the back.  ')) <> 1 then raise exception 'FAIL: send did not return one row'; end if;
end $$;
reset role;
do $$
declare m record; n record;
begin
  if (select count(*) from public.messages) <> 1 then raise exception 'FAIL: % messages, not 1', (select count(*) from public.messages); end if;
  if (select count(*) from public.notifications) <> 1 then raise exception 'FAIL: % notifications, not 1', (select count(*) from public.notifications); end if;
  select * into m from public.messages;
  select * into n from public.notifications;
  if m.contact_id <> '30000000-0000-0000-0000-0000000000a1' or m.direction <> 'out' or m.body <> 'Yes, there is parking at the back.'
     or m.sent_by_chat <> 'web:00000000-0000-0000-0000-0000000000a1' then raise exception 'FAIL: message %', m; end if;
  if n.audience <> 'parent' or n.kind <> 'staff_reply' or n.contact_id <> m.contact_id or n.delivered_at is not null
     or n.payload <> jsonb_build_object('message_id', m.id, 'contact_id', m.contact_id, 'body', m.body, 'staff_name', 'Our team')
    then raise exception 'FAIL: notification %', n; end if;
  if (select assigned_to from public.staff_threads where contact_id = m.contact_id) <> 'web:00000000-0000-0000-0000-0000000000a1'
    then raise exception 'FAIL: the owner did not take the chat'; end if;
  if (select status from public.staff_threads where contact_id = m.contact_id) <> 'staff' then raise exception 'FAIL: a reply closed the chat'; end if;
  if exists (select 1 from public.staff_threads where contact_id <> m.contact_id and assigned_to is not null)
    then raise exception 'FAIL: another chat was taken'; end if;
end $$;

-- 2. The admin: the owner has it, so someone_else (nothing written) unless she takes over; her tutor name is used.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
do $$
declare r text;
begin
  r := public._t_inbox('select * from public.staff_send_reply(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a1'', ''hi'')');
  if r <> 'someone_else' then raise exception 'FAIL: someone else''s chat: %', r; end if;
  r := public._t_inbox('select * from public.staff_send_reply(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a1'', ''hi'', false)');
  if r <> 'someone_else' then raise exception 'FAIL: someone else''s chat, take over false: %', r; end if;
  perform public.staff_send_reply('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1', 'I can help.', true);
  -- her own chat now: no take-over needed; 2000 characters is fine
  perform public.staff_send_reply('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1', repeat('y', 2000));
end $$;
reset role;
do $$ begin
  if (select count(*) from public.messages) <> 3 or (select count(*) from public.notifications) <> 3 then raise exception 'FAIL: the refusals wrote something'; end if;
  if (select assigned_to from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a1') <> 'web:00000000-0000-0000-0000-0000000000a2'
    then raise exception 'FAIL: take over did not move the chat'; end if;
  if (select count(*) from public.notifications where payload->>'staff_name' = 'Ms Tan') <> 2 then raise exception 'FAIL: the tutor name is not used'; end if;
  if not exists (select 1 from public.notifications n join public.messages m on m.id = (n.payload->>'message_id')::uuid
                  where m.body = 'I can help.' and m.sent_by_chat = 'web:00000000-0000-0000-0000-0000000000a2')
    then raise exception 'FAIL: the take-over reply is wrong'; end if;
end $$;

-- 3. A provider member can't send or close; nor can another business's owner (and A's customer isn't B's).
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a4"}';
do $$
declare r text;
begin
  r := public._t_inbox('select * from public.staff_send_reply(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a1'', ''hi'', true)');
  if r <> 'not_allowed' then raise exception 'FAIL: provider sent: %', r; end if;
  r := public._t_inbox('select public.staff_close_chat(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a1'')');
  if r <> 'not_allowed' then raise exception 'FAIL: provider closed: %', r; end if;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1"}';
do $$
declare r text;
begin
  r := public._t_inbox('select * from public.staff_send_reply(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a1'', ''hi'', true)');
  if r <> 'not_allowed' then raise exception 'FAIL: B''s owner sent in A: %', r; end if;
  r := public._t_inbox('select public.staff_close_chat(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a1'')');
  if r <> 'not_allowed' then raise exception 'FAIL: B''s owner closed in A: %', r; end if;
  r := public._t_inbox('select * from public.staff_send_reply(''10000000-0000-0000-0000-00000000000b'', ''30000000-0000-0000-0000-0000000000a1'', ''hi'')');
  if r <> 'unknown_contact' then raise exception 'FAIL: A''s customer through B: %', r; end if;
  r := public._t_inbox('select public.staff_close_chat(''10000000-0000-0000-0000-00000000000b'', ''30000000-0000-0000-0000-0000000000a1'')');
  if r <> 'ok' then raise exception 'FAIL: closing A''s customer through B: %', r; end if;   -- false: no such chat in B
  if public.staff_close_chat('10000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-0000000000a1') then raise exception 'FAIL: B closed A''s chat'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.messages) <> 3 or (select count(*) from public.notifications) <> 3 then raise exception 'FAIL: a refused caller wrote something'; end if;
  if (select status from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a1') <> 'staff' then raise exception 'FAIL: a refused caller closed it'; end if;
end $$;


-- 4. Front desk: replies (taking over), then "Finished": the chat stays with staff for 600 s (handover_at), the customer
--    is told (one 'chat_closed'), nothing is logged yet; a second press is false. A reply in the grace period keeps it open.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a3"}';
do $$ begin
  perform public.staff_send_reply('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1', 'All sorted.', true);
  if not public.staff_close_chat('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1') then raise exception 'FAIL: first close false'; end if;
  if public.staff_close_chat('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1') then raise exception 'FAIL: second close true'; end if;
  if public.staff_close_chat('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a2') then raise exception 'FAIL: closed a bot chat'; end if;
  if public.staff_close_chat('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a3') then raise exception 'FAIL: closed a chat that never was'; end if;
end $$;
reset role;
do $$
declare t record; n record;
begin
  select * into t from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a1';
  if t.status <> 'staff' or t.handover_at <> now() + interval '600 seconds' or t.handover_by <> 'web:00000000-0000-0000-0000-0000000000a3'
     or t.closed_at is not null or t.closed_by is not null then raise exception 'FAIL: grace period %', t; end if;
  if exists (select 1 from public.thread_events) then raise exception 'FAIL: logged before the bot took over'; end if;
  if (select count(*) from public.notifications where kind = 'chat_closed') <> 1 then raise exception 'FAIL: chat_closed count'; end if;
  select * into n from public.notifications where kind = 'chat_closed';
  if n.audience <> 'parent' or n.contact_id <> t.contact_id or n.payload->>'contact_id' <> t.contact_id::text
     or n.payload->>'staff_name' <> 'Our team' or (n.payload->>'handover_at')::timestamptz <> t.handover_at
     or (select count(*) from jsonb_object_keys(n.payload)) <> 3 then raise exception 'FAIL: chat_closed %', n; end if;
  if (select count(*) from public.messages) <> 4 or (select count(*) from public.notifications) <> 5 then raise exception 'FAIL: counts after close'; end if;
  -- not due yet: nothing happens
  if public.inbox_finish_handovers(now()) <> 0 or public.inbox_finish_handovers(now() + interval '599 seconds') <> 0
    then raise exception 'FAIL: finished before the grace period ended'; end if;
  if (select status from public.staff_threads where contact_id = t.contact_id) <> 'staff' then raise exception 'FAIL: closed early'; end if;
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a3"}';
do $$ begin
  perform public.staff_send_reply('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1', 'One more thing: bring a pencil.');
end $$;
reset role;
do $$ begin
  if (select handover_at is not null or handover_by is not null from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a1')
    then raise exception 'FAIL: a reply in the grace period did not keep the chat open'; end if;
  if public.inbox_finish_handovers(now() + interval '1 day') <> 0 then raise exception 'FAIL: finished a chat kept open'; end if;
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a3"}';
do $$ begin
  if not public.staff_close_chat('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1') then raise exception 'FAIL: close after reply false'; end if;
end $$;
reset role;

-- 5. The grace period ends: the bot takes over (closed_by, one 'resumed' event, 'chat_handed_back' to the customer and
--    the admin chats); a second run does nothing; after that a close is false and a reply is chat_ended.
do $$
declare t record;
begin
  if public.inbox_finish_handovers(now() + interval '600 seconds') <> 1 then raise exception 'FAIL: not finished when due'; end if;
  if public.inbox_finish_handovers(now() + interval '1 day') <> 0 then raise exception 'FAIL: finished twice'; end if;
  select * into t from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a1';
  if t.status <> 'bot' or t.closed_at is null or t.closed_by <> 'web:00000000-0000-0000-0000-0000000000a3'
     or t.handover_at is not null or t.handover_by is not null then raise exception 'FAIL: thread after handover %', t; end if;
  if (select count(*) from public.thread_events) <> 1
     or not exists (select 1 from public.thread_events where contact_id = t.contact_id and event = 'resumed'
                      and staff_chat = 'web:00000000-0000-0000-0000-0000000000a3') then raise exception 'FAIL: the resumed event'; end if;
  if (select count(*) from public.notifications where kind = 'chat_handed_back') <> 2
     or (select array_agg(audience order by audience) from public.notifications where kind = 'chat_handed_back') <> array['admin', 'parent']
     or exists (select 1 from public.notifications where kind = 'chat_handed_back' and (contact_id <> t.contact_id
                  or workspace_id <> t.workspace_id or payload <> jsonb_build_object('contact_id', t.contact_id, 'ended_by', 'staff', 'staff_name', 'Our team')))
    then raise exception 'FAIL: the chat_handed_back pair'; end if;
  if (select count(*) from public.messages) <> 5 or (select count(*) from public.notifications) <> 9 then raise exception 'FAIL: counts after handover'; end if;
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a3"}';
do $$
declare r text;
begin
  if public.staff_close_chat('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1') then raise exception 'FAIL: closed a bot chat'; end if;
  r := public._t_inbox('select * from public.staff_send_reply(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a1'', ''one more'', true)');
  if r <> 'chat_ended' then raise exception 'FAIL: reply after handover: %', r; end if;
end $$;

-- 6. The customer writes in the countdown (words not kept: no message id): the bot keeps the chat with staff
--    (bot_parent_wrote), in its own business only. And B's owner finishes B's chat.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$ begin
  if not public.staff_close_chat('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a5') then raise exception 'FAIL: close a5'; end if;
  if not public.staff_close_chat('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a6') then raise exception 'FAIL: close a6'; end if;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1"}';
do $$ begin
  if not public.staff_close_chat('10000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-0000000000b1') then raise exception 'FAIL: close b1'; end if;
end $$;
reset role;
set local role service_role;
set local request.jwt.claims = '';
do $$ begin
  if public.bot_parent_wrote('10000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-0000000000a5') <> 'none' then raise exception 'FAIL: kept through B'; end if;
  if public.bot_parent_wrote('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a5') <> 'kept' then raise exception 'FAIL: not kept'; end if;
  if public.bot_parent_wrote('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a5') <> 'none' then raise exception 'FAIL: kept twice'; end if;
  if public.bot_parent_wrote('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a3') <> 'none' then raise exception 'FAIL: kept no chat'; end if;
  if public.bot_parent_wrote('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a2') <> 'none' then raise exception 'FAIL: a bot chat'; end if;
  -- 7. An old timer never closes a newer chat: a6's customer ends the chat in the grace period, then asks again.
  if not public.bot_close_thread('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a6') then raise exception 'FAIL: a6 not ended'; end if;
  if (select handover_at from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a6') is not null then raise exception 'FAIL: timer kept after end'; end if;
  if not public.bot_open_thread('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a6', 'button') then raise exception 'FAIL: a6 not reopened'; end if;
  -- the bot's role can run the finish too: only B's chat is due
  if public.inbox_finish_handovers(now() + interval '1 day') <> 1 then raise exception 'FAIL: finish did not take exactly B''s chat'; end if;
end $$;
reset role;
do $$ begin
  if (select status from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a5') <> 'staff'
     or (select handover_at from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a5') is not null
    then raise exception 'FAIL: a5 not kept with staff'; end if;
  if (select status from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a6') <> 'staff'
     or (select handover_at from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a6') is not null
    then raise exception 'FAIL: the old timer touched a6''s new chat'; end if;
  if (select status from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000b1') <> 'bot'
     or (select closed_by from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000b1') <> 'web:00000000-0000-0000-0000-0000000000b1'
    then raise exception 'FAIL: B''s chat not handed back'; end if;
  if (select count(*) from public.notifications where kind = 'chat_handed_back' and workspace_id = '10000000-0000-0000-0000-00000000000b'
        and contact_id = '30000000-0000-0000-0000-0000000000b1') <> 2 then raise exception 'FAIL: B''s notices'; end if;
  if (select count(*) from public.messages) <> 5 or (select count(*) from public.notifications) <> 14 then raise exception 'FAIL: counts after 6 and 7'; end if;
  -- the cron job, every minute, named so the daily kopi-bot-cron-cleanup clears its runs
  if not exists (select 1 from cron.job where jobname = 'kopi-bot-handover' and schedule = '* * * * *'
                   and command like '%public.inbox_finish_handovers()%') then raise exception 'FAIL: the cron job'; end if;
end $$;

-- 8. Who may call what: anon nothing; a signed-in user none of the bot's calls or the helper; the service role (no
--    login) not the staff calls.
set local role anon;
set local request.jwt.claims = '';
do $$
declare r text; q text;
begin
  foreach q in array array[
    'select * from public.staff_send_reply(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a5'', ''hi'')',
    'select public.staff_close_chat(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a5'')',
    'select public.bot_parent_wrote(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a5'')',
    'select public.staff_keep_open(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a5'')',
    'select public.staff_reopen_chat(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a2'')',
    'select public.staff_set_inbox_keep_days(''10000000-0000-0000-0000-00000000000a'', 7)',
    'select public.inbox_finish_handovers()',
    'select public.bot_mark_notification_failed(''10000000-0000-0000-0000-00000000000a'', gen_random_uuid(), ''blocked'')',
    'select public.bot_inbox_finishing(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a5'', now())',
    'select public.inbox_is_bye(''ok'')'] loop
    r := public._t_inbox(q);
    if r <> 'denied' then raise exception 'FAIL: anon got % for %', r, q; end if;
  end loop;
end $$;
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare r text; q text;
begin
  foreach q in array array[
    'select public.bot_parent_wrote(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a5'')',
    'select public.inbox_finish_handovers()',
    'select public.bot_mark_notification_failed(''10000000-0000-0000-0000-00000000000a'', gen_random_uuid(), ''blocked'')',
    'select public.bot_inbox_finishing(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a5'', now())',
    'select public._inbox_staff_name(''10000000-0000-0000-0000-00000000000a'', ''00000000-0000-0000-0000-0000000000a1'')',
    'select public._inbox_user(''web:00000000-0000-0000-0000-0000000000a1'')',
    'select public.inbox_is_bye(''ok'')'] loop
    r := public._t_inbox(q);
    if r <> 'denied' then raise exception 'FAIL: signed-in user got % for %', r, q; end if;
  end loop;
end $$;
reset role;
set local role service_role;
set local request.jwt.claims = '';
do $$
declare r text; n uuid := (select id from public.notifications where kind = 'staff_reply' order by created_at, id limit 1);
begin
  r := public._t_inbox('select * from public.staff_send_reply(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a5'', ''hi'')');
  if r <> 'not_allowed' then raise exception 'FAIL: service role sent as staff: %', r; end if;
  r := public._t_inbox('select public.staff_close_chat(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a5'')');
  if r <> 'not_allowed' then raise exception 'FAIL: service role closed as staff: %', r; end if;
  r := public._t_inbox('select public.staff_keep_open(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a5'')');
  if r <> 'not_allowed' then raise exception 'FAIL: service role kept open as staff: %', r; end if;
  r := public._t_inbox('select public.staff_reopen_chat(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a2'')');
  if r <> 'not_allowed' then raise exception 'FAIL: service role reopened as staff: %', r; end if;
  r := public._t_inbox('select public.staff_set_inbox_keep_days(''10000000-0000-0000-0000-00000000000a'', 7)');
  if r <> 'not_allowed' then raise exception 'FAIL: service role set the keep days: %', r; end if;
  -- 9. The bot marks one failed: only that business's, once only, with a short code.
  r := public._t_inbox('select public.bot_mark_notification_failed(''10000000-0000-0000-0000-00000000000a'', ''' || n || ''', '''')');
  if r <> 'bad_reason' then raise exception 'FAIL: empty reason: %', r; end if;
  r := public._t_inbox('select public.bot_mark_notification_failed(''10000000-0000-0000-0000-00000000000a'', ''' || n || ''', ''Blocked by them!'')');
  if r <> 'bad_reason' then raise exception 'FAIL: bad reason: %', r; end if;
  r := public._t_inbox('select public.bot_mark_notification_failed(''10000000-0000-0000-0000-00000000000a'', ''' || n || ''', repeat(''x'', 41))');
  if r <> 'bad_reason' then raise exception 'FAIL: long reason: %', r; end if;
  if public.bot_mark_notification_failed('10000000-0000-0000-0000-00000000000b', n, 'blocked') then raise exception 'FAIL: marked A''s through B'; end if;
  if not public.bot_mark_notification_failed('10000000-0000-0000-0000-00000000000a', n, ' Blocked ') then raise exception 'FAIL: not marked'; end if;
  if public.bot_mark_notification_failed('10000000-0000-0000-0000-00000000000a', n, 'no_chat') then raise exception 'FAIL: marked twice'; end if;
  if public.bot_mark_notification_failed('10000000-0000-0000-0000-00000000000a', gen_random_uuid(), 'blocked') then raise exception 'FAIL: unknown id marked'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.notifications where failed_at is not null) <> 1
     or not exists (select 1 from public.notifications where failed_reason = 'blocked' and failed_at is not null and delivered_at is not null)
    then raise exception 'FAIL: the failed mark'; end if;
  if (select count(*) from public.messages) <> 5 or (select count(*) from public.notifications) <> 14 then raise exception 'FAIL: counts at the end'; end if;
  -- the column refuses anything but a short code, even written directly
  begin update public.notifications set failed_reason = 'Not a code' where kind = 'chat_closed'; raise exception 'FAIL: column took a bad reason';
  exception when check_violation then null; end;
end $$;

-- 10. The goodbye rule (the one place for it): the cases chats.ts isBye was checked on (run through it in Node), the Singlish
--     and "that's all" added on 23 Dec, and null is no goodbye; "no thanks" isn't one.
do $$
declare r record; bad text := '';
begin
  for r in select * from (values
    ('Ok thanks', true), ('Ok thanks!', true), ('ok', true), ('OK', true), ('Okay', true), ('okie', true), ('k', true),
    ('Thank you', true), ('thank you so much', true), ('Thanks very much', true), ('thx', true), ('ty', true), ('Noted', true),
    ('Noted, thank you', true), ('Got it', true), ('Great, thanks', true), ('Good', true), ('Perfect', true), ('Sure', true),
    ('Alright', true), ('Cool', true), ('Bye', true), ('Ok great', true), ('ok ok ok ok ok ok', true),
    (chr(128077), true), (chr(128591), true), (chr(128076), true), (chr(128591) || chr(127995), true),
    (chr(128077) || chr(128077), true), ('Ok ' || chr(128077), true), ('Thanks!!! ' || chr(128522), true),
    ('Ok, but what time?', false), ('ok?', false), ('Thanks Ms Tan', false), ('ok ok ok ok ok ok ok', false),
    (chr(128522), false), ('', false), ('   ', false), ('Can Ben switch to Saturdays?', false), ('no thanks', false),
    ('Ok, but how much is the trial?', false), (null, false),
    ('tq', true), ('Ok tq', true), ('tks', true), ('ok tks!', true), ('ok noted', true), ('That''s all', true),
    ('that''s all, thanks', true), ('Thats all', true), ('That is all', true), ('that' || chr(8217) || 's all ' || chr(128077), true),
    ('Thanks, that''s all', true), ('that''s all?', false), ('that''s all for now', false), ('No thanks', false),
    ('Thanks, all good', false)) v(said, bye) loop
    if public.inbox_is_bye(r.said) is distinct from r.bye then bad := bad || format(' %L', r.said); end if;
  end loop;
  if bad <> '' then raise exception 'FAIL: the goodbye rule is wrong for%', bad; end if;
end $$;

-- 11. Their goodbye after a staff reply starts the same 600 s countdown (handover_by 'parent'; nothing is sent to them);
--     before any staff reply it doesn't; the words come only from their own saved message; a question stops it, a
--     goodbye after that starts it again. When it ends: closed_by 'parent', a 'parent_ended' event (no 'resumed'), and
--     the pair of notices with ended_by 'parent' and the name of who had the chat.
set local role service_role;
set local request.jwt.claims = '';
do $$
declare m uuid;
begin
  m := public.bot_send_staff_message('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a7', 'Thanks');
  if public.bot_parent_wrote('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a7', m) <> 'none'
    then raise exception 'FAIL: a goodbye before any staff reply'; end if;
end $$;
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
do $$ begin
  perform public.staff_send_reply('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a7', 'Yes, Saturday 10 am works.');
end $$;
reset role;
set local role service_role;
set local request.jwt.claims = '';
do $$
declare a uuid := '10000000-0000-0000-0000-00000000000a'; c uuid := '30000000-0000-0000-0000-0000000000a7'; m uuid; reply uuid;
  closed_before int := (select count(*) from public.notifications where kind = 'chat_closed'); t record;
begin
  select id into reply from public.messages where contact_id = c and direction = 'out';
  -- the staff reply's words, another customer's goodbye: not theirs
  if public.bot_parent_wrote(a, c, reply) <> 'none' then raise exception 'FAIL: read the staff reply as theirs'; end if;
  m := public.bot_send_staff_message(a, '30000000-0000-0000-0000-0000000000a5', 'Ok thanks');
  if public.bot_parent_wrote(a, c, m) <> 'none' then raise exception 'FAIL: read another customer''s goodbye'; end if;
  -- words not kept (no message id): no goodbye rule
  if public.bot_parent_wrote(a, c, null) <> 'none' then raise exception 'FAIL: no words, but something changed'; end if;
  m := public.bot_send_staff_message(a, c, 'Ok thanks ' || chr(128077));
  if public.bot_parent_wrote('10000000-0000-0000-0000-00000000000b', c, m) <> 'none' then raise exception 'FAIL: through B'; end if;
  if (select handover_at from public.staff_threads where contact_id = c) is not null then raise exception 'FAIL: counting down too soon'; end if;
  if public.bot_parent_wrote(a, c, m) <> 'finishing' then raise exception 'FAIL: their goodbye did not start the countdown'; end if;
  select * into t from public.staff_threads where contact_id = c;
  if t.status <> 'staff' or t.handover_at <> now() + interval '600 seconds' or t.handover_by <> 'parent' or t.keep_open
    then raise exception 'FAIL: the countdown %', t; end if;
  if (select count(*) from public.notifications where kind = 'chat_closed') <> closed_before then raise exception 'FAIL: told them it closed'; end if;
  -- another goodbye leaves it running; a question stops it; a goodbye after that starts it again
  m := public.bot_send_staff_message(a, c, 'Thank you so much');
  if public.bot_parent_wrote(a, c, m) <> 'finishing' then raise exception 'FAIL: a second goodbye'; end if;
  m := public.bot_send_staff_message(a, c, 'Oh, can Ben come at 11 instead?');
  if public.bot_parent_wrote(a, c, m) <> 'kept' then raise exception 'FAIL: a question did not stop it'; end if;
  if (select handover_at is not null or handover_by is not null from public.staff_threads where contact_id = c)
    then raise exception 'FAIL: still counting down'; end if;
  m := public.bot_send_staff_message(a, c, 'Ok');
  if public.bot_parent_wrote(a, c, m) <> 'finishing' then raise exception 'FAIL: a goodbye after the question'; end if;
  -- not due yet; then due: back to the bot
  if public.inbox_finish_handovers(now() + interval '599 seconds') <> 0 then raise exception 'FAIL: finished early'; end if;
  if public.inbox_finish_handovers(now() + interval '600 seconds') <> 1 then raise exception 'FAIL: not finished when due'; end if;
  select * into t from public.staff_threads where contact_id = c;
  if t.status <> 'bot' or t.closed_by <> 'parent' or t.closed_at is null or t.handover_at is not null or t.handover_by is not null
    then raise exception 'FAIL: after their goodbye %', t; end if;
  if (select count(*) from public.thread_events where contact_id = c) <> 1
     or not exists (select 1 from public.thread_events where contact_id = c and event = 'parent_ended' and staff_chat is null)
    then raise exception 'FAIL: the parent_ended event'; end if;
  if (select count(*) from public.notifications where kind = 'chat_handed_back' and contact_id = c) <> 2
     or (select array_agg(audience order by audience) from public.notifications where kind = 'chat_handed_back' and contact_id = c) <> array['admin', 'parent']
     or exists (select 1 from public.notifications where kind = 'chat_handed_back' and contact_id = c
                  and payload <> jsonb_build_object('contact_id', c, 'ended_by', 'parent', 'staff_name', 'Ms Tan'))
    then raise exception 'FAIL: the notices after their goodbye'; end if;
end $$;
reset role;

-- 12. Keep open (and Undo after "Finished"): owner, admin, front desk. It stops the countdown, and a goodbye then doesn't
--     start one, until the chat closes (keep_open is cleared then). "Finished" still works. Not a provider, not B.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
do $$ begin
  perform public.staff_send_reply('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a8', 'The trial is $30.');
  if public.staff_keep_open('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a8') then raise exception 'FAIL: kept open with no countdown'; end if;
  if not public.staff_close_chat('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a8') then raise exception 'FAIL: close a8'; end if;
end $$;
reset role;
-- their goodbye in the countdown after "Finished" leaves it as it is (still the admin's, same time)
set local role service_role;
set local request.jwt.claims = '';
do $$
declare m uuid;
begin
  m := public.bot_send_staff_message('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a8', 'Thanks!');
  if public.bot_parent_wrote('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a8', m) <> 'finishing'
    then raise exception 'FAIL: a goodbye after Finished'; end if;
  if (select handover_by from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a8') <> 'web:00000000-0000-0000-0000-0000000000a2'
    then raise exception 'FAIL: a goodbye changed the countdown after Finished'; end if;
end $$;
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a4"}';
do $$
declare r text;
begin
  r := public._t_inbox('select public.staff_keep_open(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a8'')');
  if r <> 'not_allowed' then raise exception 'FAIL: provider kept open: %', r; end if;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1"}';
do $$
declare r text;
begin
  r := public._t_inbox('select public.staff_keep_open(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a8'')');
  if r <> 'not_allowed' then raise exception 'FAIL: B''s owner kept open in A: %', r; end if;
  if public.staff_keep_open('10000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-0000000000a8') then raise exception 'FAIL: kept A''s chat open through B'; end if;
end $$;
reset role;
do $$ begin
  if (select handover_at from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a8') is null
    then raise exception 'FAIL: a refused caller stopped the countdown'; end if;
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a3"}';
do $$ begin
  if not public.staff_keep_open('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a8') then raise exception 'FAIL: Keep open false'; end if;
  if public.staff_keep_open('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a8') then raise exception 'FAIL: Keep open twice'; end if;
  if public.staff_keep_open('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a2') then raise exception 'FAIL: kept a bot chat open'; end if;
end $$;
reset role;
do $$
declare t record;
begin
  select * into t from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a8';
  if t.status <> 'staff' or t.handover_at is not null or t.handover_by is not null or not t.keep_open then raise exception 'FAIL: kept open %', t; end if;
  if public.inbox_finish_handovers(now() + interval '1 day') <> 0 then raise exception 'FAIL: finished a chat kept open'; end if;
end $$;
set local role service_role;
set local request.jwt.claims = '';
do $$
declare m uuid;
begin
  m := public.bot_send_staff_message('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a8', 'Ok thanks');
  if public.bot_parent_wrote('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a8', m) <> 'none'
    then raise exception 'FAIL: a goodbye in a chat kept open'; end if;
  if (select handover_at from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a8') is not null
    then raise exception 'FAIL: counting down in a chat kept open'; end if;
end $$;
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a3"}';
do $$ begin
  if not public.staff_close_chat('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a8') then raise exception 'FAIL: Finished in a chat kept open'; end if;
  if not public.staff_keep_open('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a8') then raise exception 'FAIL: Undo'; end if;
end $$;
reset role;
set local role service_role;
set local request.jwt.claims = '';
do $$ begin
  if (select handover_at from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a8') is not null then raise exception 'FAIL: Undo kept the countdown'; end if;
  -- the customer ends the chat: keep_open is cleared, so the next chat starts fresh
  if not public.bot_close_thread('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a8') then raise exception 'FAIL: a8 not ended'; end if;
  if (select keep_open from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a8') then raise exception 'FAIL: keep_open kept after the chat closed'; end if;
end $$;
reset role;

-- 13. Reopen and reply: a closed chat goes back to staff, taken by the caller (one 'handed_off' event, reason
--     'reopened'; nothing is sent to anyone). Not a chat that isn't closed, not through B, not by a provider.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a4"}';
do $$
declare r text;
begin
  r := public._t_inbox('select public.staff_reopen_chat(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a9'')');
  if r <> 'not_allowed' then raise exception 'FAIL: provider reopened: %', r; end if;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1"}';
do $$
declare r text;
begin
  r := public._t_inbox('select public.staff_reopen_chat(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a9'')');
  if r <> 'not_allowed' then raise exception 'FAIL: B''s owner reopened in A: %', r; end if;
  if public.staff_reopen_chat('10000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-0000000000a9') then raise exception 'FAIL: reopened A''s chat through B'; end if;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a3"}';
do $$ begin
  if not public.staff_reopen_chat('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a9') then raise exception 'FAIL: not reopened'; end if;
  if public.staff_reopen_chat('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a9') then raise exception 'FAIL: reopened twice'; end if;
  if public.staff_reopen_chat('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a2') then raise exception 'FAIL: reopened a chat never closed'; end if;
  if public.staff_reopen_chat('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a3') then raise exception 'FAIL: reopened a chat that never was'; end if;
  if public.staff_reopen_chat('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a5') then raise exception 'FAIL: reopened an open chat'; end if;
end $$;
reset role;
do $$
declare t record;
begin
  select * into t from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a9';
  if t.status <> 'staff' or t.handed_off_at <> now() or t.assigned_to <> 'web:00000000-0000-0000-0000-0000000000a3' or t.reason <> 'button'
     or t.closed_at is not null or t.closed_by is not null or t.bot_data <> '{}' or t.handover_at is not null or t.keep_open
     or t.chat_began_at is distinct from now() - interval '2 days'
    then raise exception 'FAIL: reopened %', t; end if;
  if (select count(*) from public.thread_events where contact_id = t.contact_id) <> 1
     or not exists (select 1 from public.thread_events where contact_id = t.contact_id and event = 'handed_off' and reason = 'reopened' and staff_chat is null)
    then raise exception 'FAIL: the reopened event'; end if;
  if exists (select 1 from public.notifications where contact_id = t.contact_id) then raise exception 'FAIL: a notice for the reopen'; end if;
end $$;
-- the caller has it: they reply without taking over, then press "Finished" (its countdown is read in 15); the admin
-- would have to take over
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a3"}';
do $$ begin
  perform public.staff_send_reply('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a9', 'Hi again, about Ben''s lesson.');
  if not public.staff_close_chat('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a9') then raise exception 'FAIL: close a9'; end if;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
do $$
declare r text;
begin
  r := public._t_inbox('select * from public.staff_send_reply(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a9'', ''hi'')');
  if r <> 'someone_else' then raise exception 'FAIL: a reopened chat is not the caller''s: %', r; end if;
end $$;
reset role;

-- 14. How long closed chats show (display only): owner and admin set settings.inbox_keep_days to 1, 7, 30, 90 or 365;
--     the other settings stay and nothing is deleted or written. Front desk, a provider and another business can't.
update public.workspaces set settings = '{"calendar_look": {"theme": "kopi"}}' where id = '10000000-0000-0000-0000-00000000000a';
do $$ begin
  perform set_config('kopi_test.rows', format('%s/%s/%s/%s', (select count(*) from public.messages), (select count(*) from public.staff_threads),
    (select count(*) from public.notifications), (select count(*) from public.thread_events)), true);
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare r text; d int;
begin
  foreach d in array array[0, 2, 31, 400, -7] loop
    r := public._t_inbox(format('select public.staff_set_inbox_keep_days(%L, %s)', '10000000-0000-0000-0000-00000000000a', d));
    if r <> 'bad_days' then raise exception 'FAIL: % days: %', d, r; end if;
  end loop;
  r := public._t_inbox('select public.staff_set_inbox_keep_days(''10000000-0000-0000-0000-00000000000a'', null)');
  if r <> 'bad_days' then raise exception 'FAIL: null days: %', r; end if;
  if public.staff_set_inbox_keep_days('10000000-0000-0000-0000-00000000000a', 7) <> 7 then raise exception 'FAIL: the owner set 7'; end if;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
do $$ begin
  if public.staff_set_inbox_keep_days('10000000-0000-0000-0000-00000000000a', 90) <> 90 then raise exception 'FAIL: the admin set 90'; end if;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a3"}';
do $$
declare r text;
begin
  r := public._t_inbox('select public.staff_set_inbox_keep_days(''10000000-0000-0000-0000-00000000000a'', 1)');
  if r <> 'not_allowed' then raise exception 'FAIL: front desk set the days: %', r; end if;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a4"}';
do $$
declare r text;
begin
  r := public._t_inbox('select public.staff_set_inbox_keep_days(''10000000-0000-0000-0000-00000000000a'', 1)');
  if r <> 'not_allowed' then raise exception 'FAIL: a provider set the days: %', r; end if;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1"}';
do $$
declare r text;
begin
  r := public._t_inbox('select public.staff_set_inbox_keep_days(''10000000-0000-0000-0000-00000000000a'', 1)');
  if r <> 'not_allowed' then raise exception 'FAIL: B''s owner set A''s days: %', r; end if;
  if public.staff_set_inbox_keep_days('10000000-0000-0000-0000-00000000000b', 365) <> 365 then raise exception 'FAIL: B''s owner set B''s days'; end if;
end $$;
reset role;
do $$ begin
  if (select settings from public.workspaces where id = '10000000-0000-0000-0000-00000000000a') <> '{"calendar_look": {"theme": "kopi"}, "inbox_keep_days": 90}'::jsonb
    then raise exception 'FAIL: A''s settings %', (select settings from public.workspaces where id = '10000000-0000-0000-0000-00000000000a'); end if;
  if (select settings->'inbox_keep_days' from public.workspaces where id = '10000000-0000-0000-0000-00000000000b') <> '365'::jsonb
    then raise exception 'FAIL: B''s days'; end if;
  if current_setting('kopi_test.rows') <> format('%s/%s/%s/%s', (select count(*) from public.messages), (select count(*) from public.staff_threads),
       (select count(*) from public.notifications), (select count(*) from public.thread_events))
    then raise exception 'FAIL: setting the days deleted or wrote rows'; end if;
end $$;

-- 15. What the Inbox shows, front desk can read already (so there is no read function): the chats with their countdowns
--     and keep_open, the messages, the customer and child, the next lesson with its service and tutor, the tutor name of
--     who has a chat, and the keep days; nothing of B's. A provider sees no chats and no messages.
insert into public.services(id, workspace_id, name, duration_min) values
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'Primary Maths', 60);
insert into public.bookings(workspace_id, student_contact_id, parent_contact_id, student_name, service_id, provider_id, start_at, end_at, source) values
  ('10000000-0000-0000-0000-00000000000a', '40000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a1', 'Ben',
   '50000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a1', now() + interval '2 days', now() + interval '2 days 1 hour', 'bot');
insert into public.messages(workspace_id, contact_id, direction, body) values
  ('10000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-0000000000b1', 'in', 'A message in B');
do $$ begin
  perform set_config('kopi_test.a_rows', format('%s/%s/%s/%s', (select count(*) from public.staff_threads where workspace_id = '10000000-0000-0000-0000-00000000000a'),
    (select count(*) from public.messages where workspace_id = '10000000-0000-0000-0000-00000000000a'),
    (select count(*) from public.contacts where workspace_id = '10000000-0000-0000-0000-00000000000a'),
    (select count(*) from public.bookings where workspace_id = '10000000-0000-0000-0000-00000000000a')), true);
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a3"}';
do $$
declare seen text := format('%s/%s/%s/%s', (select count(*) from public.staff_threads), (select count(*) from public.messages),
                            (select count(*) from public.contacts), (select count(*) from public.bookings));
begin
  if seen <> current_setting('kopi_test.a_rows') then
    raise exception 'FAIL: front desk sees % chats/messages/contacts/bookings, A has %', seen, current_setting('kopi_test.a_rows'); end if;
  if not exists (
    select 1 from public.staff_threads t
      join public.contacts p on p.id = t.contact_id
      join public.contacts k on k.parent_id = p.id and k.kind = 'student'
      join public.bookings b on b.student_contact_id = k.id and b.start_at > now()
      join public.services s on s.id = b.service_id
      join public.providers v on v.id = b.provider_id
     where t.contact_id = '30000000-0000-0000-0000-0000000000a1' and p.name = 'Mrs Lee' and k.name = 'Ben'
       and s.name = 'Primary Maths' and btrim(v.name) = 'Ms Tan') then raise exception 'FAIL: a chat''s customer, child and next lesson'; end if;
  if (select handover_at from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a9') <> now() + interval '600 seconds'
     or (select chat_began_at from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a9') <> now() - interval '2 days'
     or (select handover_by from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a7') is not null
     or (select closed_by from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a7') <> 'parent'
     or (select keep_open from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a9')
    then raise exception 'FAIL: the countdown and how a chat closed'; end if;
  if (select count(*) from public.messages where contact_id = '30000000-0000-0000-0000-0000000000a7') <> 6
    then raise exception 'FAIL: a7''s messages: %', (select count(*) from public.messages where contact_id = '30000000-0000-0000-0000-0000000000a7'); end if;
  if (select btrim(name) from public.providers where user_id = '00000000-0000-0000-0000-0000000000a2') <> 'Ms Tan'
    then raise exception 'FAIL: who has a chat (web:<user id> to a tutor name)'; end if;
  if (select (settings->>'inbox_keep_days')::int from public.workspaces where id = '10000000-0000-0000-0000-00000000000a') <> 90
    then raise exception 'FAIL: the keep days'; end if;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a4"}';
do $$ begin
  if exists (select 1 from public.staff_threads) or exists (select 1 from public.messages) then raise exception 'FAIL: a provider sees chats or messages'; end if;
end $$;
reset role;

-- 16. A reopened chat keeps its earlier messages (chat_began_at, set in 13): closing keeps it, a second reopen keeps the
--     first start, and a new handover from the bot is a new chat (null). In one transaction now() doesn't move, so the
--     handover time is made older by hand first (trigger off for that one update; this test rolls back).
do $$ begin
  if not public.bot_close_thread('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a9') then raise exception 'FAIL: a9 not ended'; end if;
  if (select chat_began_at from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a9') is distinct from now() - interval '2 days'
    then raise exception 'FAIL: closing lost when the chat began'; end if;
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
do $$ begin
  if not public.staff_reopen_chat('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a9') then raise exception 'FAIL: second reopen'; end if;
end $$;
reset role;
alter table public.staff_threads disable trigger staff_threads_handover_reset;
update public.staff_threads set handed_off_at = now() - interval '1 hour' where contact_id = '30000000-0000-0000-0000-0000000000a9';
alter table public.staff_threads enable trigger staff_threads_handover_reset;
do $$
declare t record;
begin
  select * into t from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a9';
  if t.chat_began_at is distinct from now() - interval '2 days' or t.assigned_to <> 'web:00000000-0000-0000-0000-0000000000a2'
    then raise exception 'FAIL: a second reopen lost the first start: %', t.chat_began_at; end if;
  if not public.bot_close_thread('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a9') then raise exception 'FAIL: a9 not ended again'; end if;
  if not public.bot_open_thread('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a9', 'button') then raise exception 'FAIL: a9 new handover'; end if;
  select * into t from public.staff_threads where contact_id = '30000000-0000-0000-0000-0000000000a9';
  if t.status <> 'staff' or t.handed_off_at <> now() or t.chat_began_at is not null
    then raise exception 'FAIL: a new handover kept an old start: %', t.chat_began_at; end if;
end $$;

-- 17. "Finished" still counting down (bot_inbox_finishing, right before the customer is told): true only for that
--     business, that chat and that countdown; false once kept open (Undo).
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a3"}';
do $$ begin
  if not public.staff_close_chat('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a9') then raise exception 'FAIL: a9 finished'; end if;
end $$;
reset role;
set local role service_role;
set local request.jwt.claims = '';
do $$ begin
  if not public.bot_inbox_finishing('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a9', now() + interval '600 seconds')
    then raise exception 'FAIL: not seen as finishing'; end if;
  if public.bot_inbox_finishing('10000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-0000000000a9', now() + interval '600 seconds')
    then raise exception 'FAIL: finishing through B'; end if;
  if public.bot_inbox_finishing('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a9', now() + interval '601 seconds')
    then raise exception 'FAIL: another countdown counted'; end if;
  if public.bot_inbox_finishing('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a5', now() + interval '600 seconds')
    then raise exception 'FAIL: another chat counted'; end if;
end $$;
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a3"}';
do $$ begin
  if not public.staff_keep_open('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a9') then raise exception 'FAIL: a9 kept open'; end if;
end $$;
reset role;
do $$ begin
  if public.bot_inbox_finishing('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a9', now() + interval '600 seconds')
    then raise exception 'FAIL: still finishing after Undo'; end if;
end $$;

select 'PASS' as result;
rollback;

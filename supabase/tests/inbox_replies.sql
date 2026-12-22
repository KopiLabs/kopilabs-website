-- The Inbox (kopilabs-website#51): staff_send_reply, staff_close_chat, bot_cancel_handover, inbox_finish_handovers,
-- bot_mark_notification_failed. Owner, admin and front desk can send and close; a provider, another business's owner,
-- anon and the bot's service role (no login) can't; every refusal has its hint; one send = one 'out' message + one
-- 'staff_reply' notification + the chat taken; someone else's chat needs p_take_over. "Finished" starts a 600 s grace
-- period (one 'chat_closed' to the customer; a second press is false); a reply from staff, or the customer writing
-- (bot_cancel_handover), keeps the chat with staff; when it ends the bot takes over (one 'resumed' event, one pair of
-- 'chat_handed_back' notices); an old timer never closes a newer chat; only the service role runs the bot's calls.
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
  ('30000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'parent', 'Mrs Lee (B)');
insert into public.contacts(id, workspace_id, kind, name, parent_id) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'student', 'Ben', '30000000-0000-0000-0000-0000000000a1');
insert into public.staff_threads(workspace_id, contact_id, status, reason, handed_off_at) values
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1', 'staff', 'button', now()),
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a2', 'bot', 'button', now() - interval '1 day'),
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a5', 'staff', 'button', now()),
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a6', 'staff', 'button', now() - interval '1 hour'),
  ('10000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-0000000000b1', 'staff', 'button', now());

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
                  or workspace_id <> t.workspace_id or payload <> jsonb_build_object('contact_id', t.contact_id, 'staff_name', 'Our team')))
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

-- 6. The customer writes in the grace period: the bot keeps the chat with staff (bot_cancel_handover), in its own
--    business only. And B's owner finishes B's chat.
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
  if public.bot_cancel_handover('10000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-0000000000a5') then raise exception 'FAIL: cancelled through B'; end if;
  if not public.bot_cancel_handover('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a5') then raise exception 'FAIL: not cancelled'; end if;
  if public.bot_cancel_handover('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a5') then raise exception 'FAIL: cancelled twice'; end if;
  if public.bot_cancel_handover('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a3') then raise exception 'FAIL: cancelled no chat'; end if;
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
    'select public.bot_cancel_handover(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a5'')',
    'select public.inbox_finish_handovers()',
    'select public.bot_mark_notification_failed(gen_random_uuid(), ''blocked'')'] loop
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
    'select public.bot_cancel_handover(''10000000-0000-0000-0000-00000000000a'', ''30000000-0000-0000-0000-0000000000a5'')',
    'select public.inbox_finish_handovers()',
    'select public.bot_mark_notification_failed(gen_random_uuid(), ''blocked'')',
    'select public._inbox_staff_name(''10000000-0000-0000-0000-00000000000a'', ''00000000-0000-0000-0000-0000000000a1'')'] loop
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
  -- 9. The bot marks one failed: once only, with a short code.
  r := public._t_inbox('select public.bot_mark_notification_failed(''' || n || ''', '''')');
  if r <> 'bad_reason' then raise exception 'FAIL: empty reason: %', r; end if;
  r := public._t_inbox('select public.bot_mark_notification_failed(''' || n || ''', ''Blocked by them!'')');
  if r <> 'bad_reason' then raise exception 'FAIL: bad reason: %', r; end if;
  r := public._t_inbox('select public.bot_mark_notification_failed(''' || n || ''', repeat(''x'', 41))');
  if r <> 'bad_reason' then raise exception 'FAIL: long reason: %', r; end if;
  if not public.bot_mark_notification_failed(n, ' Blocked ') then raise exception 'FAIL: not marked'; end if;
  if public.bot_mark_notification_failed(n, 'no_chat') then raise exception 'FAIL: marked twice'; end if;
  if public.bot_mark_notification_failed(gen_random_uuid(), 'blocked') then raise exception 'FAIL: unknown id marked'; end if;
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

select 'PASS' as result;
rollback;

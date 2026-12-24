-- The Inbox (kopilabs-website#51; the page: src/app/(app)/dashboard/inbox/chats.ts): staff reply to a customer, finish,
-- keep open and reopen a chat from the dashboard; the bot delivers what these queue. NOT add-only, so it needs Rif's OK:
-- new nullable columns on two existing tables (notifications, staff_threads), a trigger on staff_threads, a cron job every
-- minute, and staff_ functions callable by signed-in users (each checks the caller's role in that business). No existing
-- function, policy, column or row changes.
--   staff_send_reply      owner, admin, front desk (can_serve): saves the reply in messages ('out'), queues a 'staff_reply'
--                         notification to the customer, and takes the chat (staff_threads.assigned_to = 'web:<user id>').
--                         A reply during a countdown (below) keeps the chat open.
--   staff_close_chat      same people: "Finished". The chat stays with staff for 10 minutes (the Inbox's HANDOVER, 600 s),
--                         so the customer can still write; staff_threads.handover_at says when the bot takes over.
--                         Queues 'chat_closed' to the customer.
--   bot_parent_wrote      the bot (service role only), on every customer message while the chat is with staff. The ONE
--                         place for the Inbox's goodbye rule (inbox_is_bye, chats.ts isBye): after a staff reply, a short
--                         goodbye ("Ok thanks", a thumbs up) starts the same 10-minute countdown (handover_by 'parent');
--                         anything else stops a countdown, so the chat stays with staff. The words are read from the saved
--                         message (p_message), never passed in: no saved message (the notice doesn't cover keeping them
--                         yet), no goodbye rule.
--   staff_keep_open       owner, admin, front desk: stops a countdown ("Keep open", and "Undo" after "Finished"); a later
--                         goodbye then doesn't start one (keep_open), until the chat closes.
--   staff_reopen_chat     same people: a closed chat goes back to staff, taken by the caller ("Reopen and reply"). It
--                         keeps its earlier messages: staff_threads.chat_began_at is when it first began (a reopen is a
--                         new handover, so handed_off_at moves on, as the bot's timers need).
--   staff_set_inbox_keep_days  owner, admin (is_staff): how long closed chats show in the Inbox, settings.inbox_keep_days
--                         (1, 7, 30, 90 or 365; display only: deleting stays the retention sweep).
--   inbox_finish_handovers  cron (kopi-bot-handover), every minute: each chat whose countdown is over goes back to the bot
--                         (closed_at, closed_by, a 'resumed' event, or 'parent_ended' after their goodbye) and
--                         'chat_handed_back' is queued to the customer and the admin chats.
--   bot_inbox_finishing   the bot (service role only): is this "Finished" still counting down? Checked right before the
--                         customer is told, so an Undo just after it sends nothing.
--   bot_mark_notification_failed  the bot (service role only): a notification of that business it could not deliver, with
--                         a short reason (notifications have no read policy, so showing "not delivered" in the Inbox
--                         needs a read later).
-- Any other change of a chat's status (the customer ends it, a Telegram Resume, a new handoff, a reopen) clears a pending
-- countdown and keep_open, so an old timer never closes a newer chat (trigger staff_threads_handover_reset). A new
-- handover (handed_off_at changes) also clears chat_began_at: a new chat; only a reopen sets it again.
-- The person who replied: members have no name, so the name of the provider linked to that login, else "Our team".
-- The notifications' contact_id is also in the payload: bot_claim_notifications returns the payload, not that column.
-- Owner, admin and front desk can already read what the Inbox shows (staff_threads, messages, contacts, bookings,
-- services, providers: can_serve / is_member policies), so there is no read function.

alter table public.notifications
  add column failed_at     timestamptz,
  add column failed_reason text check (failed_reason is null or failed_reason ~ '^[a-z][a-z_]{0,39}$');

alter table public.staff_threads
  add column handover_at timestamptz,   -- set while a countdown runs: the bot takes over at this time
  add column handover_by text,          -- 'web:<user id>' who pressed "Finished", or 'parent' (their goodbye)
  add column keep_open boolean not null default false,  -- staff stopped a countdown: no goodbye starts one again
  add column chat_began_at timestamptz;  -- a reopened chat: when it first began (its earlier messages show); else null,
                                         -- and the chat began at handed_off_at

create function public._staff_threads_handover_reset() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status is distinct from old.status or new.handed_off_at is distinct from old.handed_off_at then
    new.handover_at := null; new.handover_by := null; new.keep_open := false;
  end if;
  if new.handed_off_at is distinct from old.handed_off_at then
    new.chat_began_at := null;  -- a new handover is a new chat (staff_reopen_chat sets it again afterwards)
  end if;
  return new;
end $$;
revoke execute on function public._staff_threads_handover_reset() from public, anon, authenticated;
create trigger staff_threads_handover_reset before update on public.staff_threads
  for each row execute function public._staff_threads_handover_reset();

create function public._inbox_staff_name(p_workspace uuid, p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(btrim(p.name), '') from providers p where p.workspace_id = p_workspace and p.user_id = p_user), 'Our team')
$$;
revoke execute on function public._inbox_staff_name(uuid, uuid) from public, anon, authenticated;

-- 'web:<user id>' -> the user id; anything else (a Telegram 'staff:<chat>', 'parent', null) -> null
create function public._inbox_user(p_by text) returns uuid
language sql immutable set search_path = public as $$
  select case when p_by ~ '^web:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then substr(p_by, 5)::uuid end
$$;
revoke execute on function public._inbox_user(text) from public, anon, authenticated;

-- The Inbox's goodbye rule, the one place for it (the page shows what this decides): no "?"; then only these words, 6 at
-- most ("Ok thanks" yes, "Ok, but what time?" no; Singlish "tq", "tks"; "that's all" / "that is all" as one word); with no
-- words at all, a thumbs up, folded hands or ok hand. Not "no thanks" (it can answer an offer, not end the chat).
create function public.inbox_is_bye(p_text text) returns boolean
language sql immutable set search_path = public as $$
  select case
    when strpos(coalesce(p_text, ''), '?') > 0 then false
    when cardinality(w) > 0 then cardinality(w) <= 6 and w <@ array['ok', 'okay', 'okie', 'k', 'thanks', 'thank', 'you',
      'thx', 'ty', 'tq', 'tks', 'noted', 'got', 'it', 'great', 'good', 'perfect', 'sure', 'alright', 'cool', 'bye', 'so',
      'much', 'very', 'thatsall']
    else coalesce(p_text, '') ~ ('[' || chr(128077) || chr(128591) || chr(128076) || ']')
  end
  from (select array_remove(regexp_split_to_array(regexp_replace(
                 regexp_replace(lower(coalesce(p_text, '')), 'that([''' || chr(8217) || ']?s| is) all', 'thatsall', 'g'),
                 '[^a-z[:space:]]', ' ', 'g'), '[[:space:]]+'), '') as w) words
$$;
revoke execute on function public.inbox_is_bye(text) from public, anon, authenticated;

-- Returns the saved message and the queued notification. Refusals (hints): not_allowed, unknown_contact, bad_body,
-- chat_ended (the chat isn't with staff), someone_else (another person has it; p_take_over takes it from them).
create function public.staff_send_reply(p_workspace uuid, p_contact uuid, p_body text, p_take_over boolean default false)
returns table(message_id uuid, notification_id uuid)
language plpgsql security definer set search_path = public as $$
declare body text := btrim(coalesce(p_body, '')); me text; t staff_threads; m uuid; n uuid;
begin
  if auth.uid() is null or not public.can_serve(p_workspace) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if not exists (select 1 from contacts where id = p_contact and workspace_id = p_workspace and kind = 'parent')
    then raise exception 'Unknown contact' using hint = 'unknown_contact'; end if;
  if body = '' or char_length(body) > 2000 then raise exception 'Message must be 1 to 2000 characters' using hint = 'bad_body'; end if;
  me := 'web:' || auth.uid()::text;
  -- one reply at a time per chat: the thread row is locked until this commits
  select * into t from staff_threads where workspace_id = p_workspace and contact_id = p_contact for update;
  if t.contact_id is null or t.status <> 'staff' then raise exception 'This chat is no longer with the team' using hint = 'chat_ended'; end if;
  if t.assigned_to is not null and t.assigned_to <> me and not coalesce(p_take_over, false)
    then raise exception 'Someone else is replying' using hint = 'someone_else'; end if;
  insert into messages(workspace_id, contact_id, direction, body, sent_by_chat) values (p_workspace, p_contact, 'out', body, me)
  returning id into m;
  insert into notifications(workspace_id, audience, kind, contact_id, payload)
  values (p_workspace, 'parent', 'staff_reply', p_contact,
          jsonb_build_object('message_id', m, 'contact_id', p_contact, 'body', body,
                             'staff_name', public._inbox_staff_name(p_workspace, auth.uid())))
  returning id into n;
  update staff_threads set assigned_to = me, handover_at = null, handover_by = null, updated_at = now()
   where workspace_id = p_workspace and contact_id = p_contact;
  return query select m, n;
end $$;
revoke execute on function public.staff_send_reply(uuid, uuid, text, boolean) from public, anon;
grant execute on function public.staff_send_reply(uuid, uuid, text, boolean) to authenticated, service_role;

-- "Finished": true if the grace period started; false (nothing written) if the chat isn't with staff or is already finishing.
create function public.staff_close_chat(p_workspace uuid, p_contact uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare me text; due_at timestamptz := now() + interval '600 seconds';
begin
  if auth.uid() is null or not public.can_serve(p_workspace) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  me := 'web:' || auth.uid()::text;
  update staff_threads set handover_at = due_at, handover_by = me, updated_at = now()
   where workspace_id = p_workspace and contact_id = p_contact and status = 'staff' and handover_at is null;
  if not found then return false; end if;
  insert into notifications(workspace_id, audience, kind, contact_id, payload)
  values (p_workspace, 'parent', 'chat_closed', p_contact,
          jsonb_build_object('contact_id', p_contact, 'staff_name', public._inbox_staff_name(p_workspace, auth.uid()), 'handover_at', due_at));
  return true;
end $$;
revoke execute on function public.staff_close_chat(uuid, uuid) from public, anon;
grant execute on function public.staff_close_chat(uuid, uuid) to authenticated, service_role;

-- The customer wrote while the chat is with staff. p_message: the saved message (bot_send_staff_message), or null when the
-- words aren't kept. 'finishing' = their goodbye after a staff reply started the countdown (or one already runs);
-- 'kept' = a countdown was stopped, the chat stays with staff; 'none' = nothing changed.
create function public.bot_parent_wrote(p_workspace uuid, p_contact uuid, p_message uuid default null) returns text
language plpgsql security definer set search_path = public as $$
declare t staff_threads; said text;
begin
  select * into t from staff_threads where workspace_id = p_workspace and contact_id = p_contact for update;
  if t.contact_id is null or t.status <> 'staff' then return 'none'; end if;
  if p_message is not null then
    select m.body into said from messages m
     where m.id = p_message and m.workspace_id = p_workspace and m.contact_id = p_contact and m.direction = 'in';
  end if;
  if said is not null and public.inbox_is_bye(said) then
    if t.handover_at is not null then return 'finishing'; end if;          -- a goodbye doesn't stop a countdown
    if not t.keep_open and exists (select 1 from messages m where m.workspace_id = p_workspace and m.contact_id = p_contact
                                     and m.direction = 'out' and m.created_at >= t.handed_off_at) then
      update staff_threads set handover_at = now() + interval '600 seconds', handover_by = 'parent', updated_at = now()
       where workspace_id = p_workspace and contact_id = p_contact;
      return 'finishing';
    end if;
  end if;
  if t.handover_at is not null then
    update staff_threads set handover_at = null, handover_by = null, updated_at = now()
     where workspace_id = p_workspace and contact_id = p_contact;
    return 'kept';
  end if;
  return 'none';
end $$;
revoke execute on function public.bot_parent_wrote(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.bot_parent_wrote(uuid, uuid, uuid) to service_role;

-- "Keep open" (and "Undo" after "Finished"): stops the countdown; no goodbye starts another until the chat closes.
-- False if no countdown was running.
create function public.staff_keep_open(p_workspace uuid, p_contact uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_serve(p_workspace) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  update staff_threads set handover_at = null, handover_by = null, keep_open = true, updated_at = now()
   where workspace_id = p_workspace and contact_id = p_contact and status = 'staff' and handover_at is not null;
  return found;
end $$;
revoke execute on function public.staff_keep_open(uuid, uuid) from public, anon;
grant execute on function public.staff_keep_open(uuid, uuid) to authenticated, service_role;

-- "Reopen and reply": a closed chat goes back to staff, taken by the caller (a 'handed_off' event, reason 'reopened').
-- It keeps its earlier messages: chat_began_at is when it first began, also after a second reopen. The customer hears
-- nothing until a reply. False if the chat isn't closed.
create function public.staff_reopen_chat(p_workspace uuid, p_contact uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_began timestamptz;
begin
  if auth.uid() is null or not public.can_serve(p_workspace) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  select coalesce(chat_began_at, handed_off_at) into v_began from staff_threads
   where workspace_id = p_workspace and contact_id = p_contact and status = 'bot' and closed_at is not null for update;
  if not found then return false; end if;
  update staff_threads set status = 'staff', handed_off_at = now(), assigned_to = 'web:' || auth.uid()::text,
         closed_at = null, closed_by = null, bot_data = '{}', updated_at = now()
   where workspace_id = p_workspace and contact_id = p_contact;
  -- after the trigger, which clears chat_began_at for a new handover
  update staff_threads set chat_began_at = v_began where workspace_id = p_workspace and contact_id = p_contact;
  insert into thread_events(workspace_id, contact_id, event, reason) values (p_workspace, p_contact, 'handed_off', 'reopened');
  return true;
end $$;
revoke execute on function public.staff_reopen_chat(uuid, uuid) from public, anon;
grant execute on function public.staff_reopen_chat(uuid, uuid) to authenticated, service_role;

-- How long closed chats show in the Inbox (display only), next to the other settings. Owner and admin. Returns the days.
create function public.staff_set_inbox_keep_days(p_workspace uuid, p_days int) returns int
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_staff(p_workspace) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if p_days is null or p_days not in (1, 7, 30, 90, 365)
    then raise exception 'Keep closed chats for 1, 7, 30, 90 or 365 days' using hint = 'bad_days'; end if;
  update workspaces set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('inbox_keep_days', p_days)
   where id = p_workspace;
  return p_days;
end $$;
revoke execute on function public.staff_set_inbox_keep_days(uuid, int) from public, anon;
grant execute on function public.staff_set_inbox_keep_days(uuid, int) to authenticated, service_role;

-- Every chat whose countdown is over goes back to the bot. Returns how many. Run every minute by cron.
create function public.inbox_finish_handovers(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with due as (
    select t.workspace_id, t.contact_id, t.handover_by from staff_threads t
     where t.status = 'staff' and t.handover_at is not null and t.handover_at <= p_now
     order by t.handover_at limit 500
     for update skip locked
  ), done as (
    update staff_threads t set status = 'bot', closed_at = now(), closed_by = d.handover_by, updated_at = now()
      from due d where t.workspace_id = d.workspace_id and t.contact_id = d.contact_id
    returning t.workspace_id, t.contact_id, d.handover_by, t.assigned_to
  ), logged as (
    insert into thread_events(workspace_id, contact_id, event, staff_chat)
    select workspace_id, contact_id, case when handover_by = 'parent' then 'parent_ended' else 'resumed' end,
           case when handover_by = 'parent' then null else handover_by end from done
  ), queued as (
    -- staff_name: who pressed "Finished"; after their goodbye, who had the chat
    insert into notifications(workspace_id, audience, kind, contact_id, payload)
    select d.workspace_id, a, 'chat_handed_back', d.contact_id,
           jsonb_build_object('contact_id', d.contact_id,
                              'ended_by', case when d.handover_by = 'parent' then 'parent' else 'staff' end,
                              'staff_name', public._inbox_staff_name(d.workspace_id, public._inbox_user(
                                case when d.handover_by = 'parent' then d.assigned_to else d.handover_by end)))
      from done d cross join unnest(array['parent', 'admin']) a
  )
  select count(*) into n from done;
  return n;
end $$;
revoke execute on function public.inbox_finish_handovers(timestamptz) from public, anon, authenticated;
grant execute on function public.inbox_finish_handovers(timestamptz) to service_role;
-- the name starts with kopi-bot- so the daily kopi-bot-cron-cleanup also clears its run history
select cron.schedule('kopi-bot-handover', '* * * * *', $cron$select public.inbox_finish_handovers()$cron$);

-- "Finished" still counting down, for the customer's "has finished" message: the chat is with staff and its countdown is
-- the one in the notice (p_handover_at, from the chat_closed payload). False after Keep open / Undo, a newer "Finished",
-- or the chat going back to the bot, so the bot sends nothing.
create function public.bot_inbox_finishing(p_workspace uuid, p_contact uuid, p_handover_at timestamptz) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff_threads where workspace_id = p_workspace and contact_id = p_contact
                    and status = 'staff' and handover_at = p_handover_at)
$$;
revoke execute on function public.bot_inbox_finishing(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.bot_inbox_finishing(uuid, uuid, timestamptz) to service_role;

-- The bot could not deliver it: marked delivered (no retry) and failed, with a short code (blocked, no_chat,
-- window_closed_held, ...). Only that business's notification. False if it was already marked failed, isn't that
-- business's, or doesn't exist.
create function public.bot_mark_notification_failed(p_workspace uuid, p_notification uuid, p_reason text) returns boolean
language plpgsql security definer set search_path = public as $$
declare why text := lower(btrim(coalesce(p_reason, '')));
begin
  if why !~ '^[a-z][a-z_]{0,39}$' then raise exception 'Reason looks wrong' using hint = 'bad_reason'; end if;
  update notifications set failed_at = now(), failed_reason = why, delivered_at = coalesce(delivered_at, now())
   where id = p_notification and workspace_id = p_workspace and failed_at is null;
  return found;
end $$;
revoke execute on function public.bot_mark_notification_failed(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.bot_mark_notification_failed(uuid, uuid, text) to service_role;

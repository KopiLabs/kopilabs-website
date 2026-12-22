-- The Inbox: staff reply to a customer and close a chat from the dashboard; the bot delivers what these queue
-- (kopilabs-website#51). Add-only: new functions, a trigger and cron job of their own, two nullable columns on
-- notifications and two on staff_threads; no existing function, policy or column changes.
--   staff_send_reply      owner, admin, front desk (can_serve): saves the reply in messages ('out'), queues a 'staff_reply'
--                         notification to the customer, and takes the chat (staff_threads.assigned_to = 'web:<user id>').
--                         A reply during the grace period below keeps the chat open.
--   staff_close_chat      same people: "Finished". The chat stays with staff for a grace period of 10 minutes (the Inbox's
--                         HANDOVER, 600 s: src/app/(app)/dashboard/inbox/sample-chats.ts), so the customer can still reply;
--                         staff_threads.handover_at says when the bot takes over. Queues 'chat_closed' to the customer.
--   bot_cancel_handover   the bot (service role only), when the customer writes during the grace period: the chat stays
--                         with staff (the Inbox shows it as waiting again).
--   inbox_finish_handovers  run every minute by cron (kopi-bot-handover): every chat whose grace period is over goes back
--                         to the bot (closed_at, closed_by, a 'resumed' event) and 'chat_handed_back' is queued to the
--                         customer and the admin chats.
--   bot_mark_notification_failed  the bot (service role only): a notification it could not deliver, with a short reason,
--                         so the Inbox can show "not delivered".
-- Any other change of a chat's status (the customer ends it, a Telegram Resume, a new handoff) clears a pending
-- handover, so an old timer never closes a newer chat (trigger staff_threads_handover_reset).
-- The person who replied: members have no name, so the name of the provider linked to that login, else "Our team".
-- The notifications' contact_id is also in the payload: bot_claim_notifications returns the payload, not that column.

alter table public.notifications
  add column failed_at     timestamptz,
  add column failed_reason text check (failed_reason is null or failed_reason ~ '^[a-z][a-z_]{0,39}$');

alter table public.staff_threads
  add column handover_at timestamptz,   -- set while "Finished" counts down: the bot takes over at this time
  add column handover_by text;          -- 'web:<user id>' of the person who pressed it

create function public._staff_threads_handover_reset() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status is distinct from old.status or new.handed_off_at is distinct from old.handed_off_at then
    new.handover_at := null; new.handover_by := null;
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

-- The customer wrote during the grace period: the chat stays with staff. False if no handover was pending.
create function public.bot_cancel_handover(p_workspace uuid, p_contact uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update staff_threads set handover_at = null, handover_by = null, updated_at = now()
   where workspace_id = p_workspace and contact_id = p_contact and status = 'staff' and handover_at is not null;
  return found;
end $$;
revoke execute on function public.bot_cancel_handover(uuid, uuid) from public, anon, authenticated;
grant execute on function public.bot_cancel_handover(uuid, uuid) to service_role;

-- Every chat whose grace period is over goes back to the bot. Returns how many. Run every minute by cron.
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
    returning t.workspace_id, t.contact_id, d.handover_by
  ), logged as (
    insert into thread_events(workspace_id, contact_id, event, staff_chat)
    select workspace_id, contact_id, 'resumed', handover_by from done
  ), queued as (
    insert into notifications(workspace_id, audience, kind, contact_id, payload)
    select d.workspace_id, a, 'chat_handed_back', d.contact_id,
           jsonb_build_object('contact_id', d.contact_id,
                              'staff_name', public._inbox_staff_name(d.workspace_id, nullif(substr(d.handover_by, 5), '')::uuid))
      from done d cross join unnest(array['parent', 'admin']) a
  )
  select count(*) into n from done;
  return n;
end $$;
revoke execute on function public.inbox_finish_handovers(timestamptz) from public, anon, authenticated;
grant execute on function public.inbox_finish_handovers(timestamptz) to service_role;
-- the name starts with kopi-bot- so the daily kopi-bot-cron-cleanup also clears its run history
select cron.schedule('kopi-bot-handover', '* * * * *', $cron$select public.inbox_finish_handovers()$cron$);

-- The bot could not deliver it: marked delivered (no retry) and failed, with a short code (blocked, no_chat,
-- window_closed_held, ...). False if it was already marked failed or doesn't exist.
create function public.bot_mark_notification_failed(p_notification uuid, p_reason text) returns boolean
language plpgsql security definer set search_path = public as $$
declare why text := lower(btrim(coalesce(p_reason, '')));
begin
  if why !~ '^[a-z][a-z_]{0,39}$' then raise exception 'Reason looks wrong' using hint = 'bad_reason'; end if;
  update notifications set failed_at = now(), failed_reason = why, delivered_at = coalesce(delivered_at, now())
   where id = p_notification and failed_at is null;
  return found;
end $$;
revoke execute on function public.bot_mark_notification_failed(uuid, text) from public, anon, authenticated;
grant execute on function public.bot_mark_notification_failed(uuid, text) to service_role;

-- The Inbox: staff reply to a customer and close a chat from the dashboard; the bot delivers what these queue
-- (kopilabs-website#51). Add-only: three new functions and two nullable columns on notifications; no existing function,
-- policy or column changes.
--   staff_send_reply      owner, admin, front desk (can_serve): saves the reply in messages ('out'), queues a 'staff_reply'
--                         notification to the customer, and takes the chat (staff_threads.assigned_to = 'web:<user id>').
--   staff_close_chat      same people: hands the chat back to the bot, logs 'resumed', and queues 'chat_closed' to the
--                         customer and to the admin chats (so the bot can take the Resume buttons off its alerts).
--   bot_mark_notification_failed  the bot (service role only): a notification it could not deliver, with a short reason,
--                         so the Inbox can show "not delivered".
-- The person who replied: members have no name, so the name of the provider linked to this login, else "Our team".
-- The notifications' contact_id is also in the payload: bot_claim_notifications returns the payload, not that column.

alter table public.notifications
  add column failed_at     timestamptz,
  add column failed_reason text check (failed_reason is null or failed_reason ~ '^[a-z][a-z_]{0,39}$');

create function public._inbox_staff_name(p_workspace uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(btrim(p.name), '') from providers p where p.workspace_id = p_workspace and p.user_id = auth.uid()), 'Our team')
$$;
revoke execute on function public._inbox_staff_name(uuid) from public, anon, authenticated;

-- Returns the saved message and the queued notification. Refusals (hints): not_allowed, unknown_contact, bad_body,
-- chat_ended (the chat isn't with staff), someone_else (another person has it; p_take_over takes it from them).
create function public.staff_send_reply(p_workspace uuid, p_contact uuid, p_body text, p_take_over boolean default false)
returns table(message_id uuid, notification_id uuid)
language plpgsql security definer set search_path = public as $$
declare body text := btrim(coalesce(p_body, '')); me text; t staff_threads; m uuid; n uuid; who text;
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
  who := public._inbox_staff_name(p_workspace);
  insert into messages(workspace_id, contact_id, direction, body, sent_by_chat) values (p_workspace, p_contact, 'out', body, me)
  returning id into m;
  insert into notifications(workspace_id, audience, kind, contact_id, payload)
  values (p_workspace, 'parent', 'staff_reply', p_contact,
          jsonb_build_object('message_id', m, 'contact_id', p_contact, 'body', body, 'staff_name', who))
  returning id into n;
  update staff_threads set assigned_to = me, updated_at = now() where workspace_id = p_workspace and contact_id = p_contact;
  return query select m, n;
end $$;
revoke execute on function public.staff_send_reply(uuid, uuid, text, boolean) from public, anon;
grant execute on function public.staff_send_reply(uuid, uuid, text, boolean) to authenticated, service_role;

-- True if the chat was with staff and is now back with the bot; false (nothing written) if it wasn't with staff.
create function public.staff_close_chat(p_workspace uuid, p_contact uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare me text; who text;
begin
  if auth.uid() is null or not public.can_serve(p_workspace) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  me := 'web:' || auth.uid()::text;
  update staff_threads set status = 'bot', closed_at = now(), closed_by = me, updated_at = now()
   where workspace_id = p_workspace and contact_id = p_contact and status = 'staff';
  if not found then return false; end if;
  who := public._inbox_staff_name(p_workspace);
  insert into thread_events(workspace_id, contact_id, event, staff_chat) values (p_workspace, p_contact, 'resumed', me);
  insert into notifications(workspace_id, audience, kind, contact_id, payload)
  select p_workspace, a, 'chat_closed', p_contact, jsonb_build_object('contact_id', p_contact, 'staff_name', who)
    from unnest(array['parent', 'admin']) a;
  return true;
end $$;
revoke execute on function public.staff_close_chat(uuid, uuid) from public, anon;
grant execute on function public.staff_close_chat(uuid, uuid) to authenticated, service_role;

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

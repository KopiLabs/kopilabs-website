-- Inbox retention: 12 months after a chat with the team closed, its messages and its staff_threads row are deleted.
-- Draft for Rif to decide (kopilabs-website#51's Inbox; the bot's privacy notice v7). The notice v7 is to say that a
-- parent's messages to the team and the team's replies are "kept for up to 12 months after the chat ends, then
-- deleted"; this is what deletes them. It has to be live before that notice is, and before the bot saves any
-- parent message for the Inbox (it saves none until v7).
--
-- What goes, per business and parent (workspace_id and contact_id together, never one without the other):
--   - each message, 12 months after the chat it was in closed: the first close at or after it (inbox_chat_ends
--     keeps every close, so a parent who asks again later doesn't keep the earlier chat's messages; review 23 Dec);
--   - a closed chat's staff_threads row, 12 months after it closed. That row holds ids, times and the reason only (no
--     message text). A parent with no row is with the bot, like one who never asked for the team.
-- What stays:
--   - an open chat (status 'staff'), however old, and a reopened one: all of it, until 12 months after it closes (a
--     reopen drops the closes inside the reopened chat);
--   - a message written after the last close, or with no chat at all, until it is 12 months old (review 23 Dec: it
--     was kept forever), unless an open chat holds it;
--   - every other parent's;
--   - everything else about the parent (contact, bookings, consent, invoices). Erasing a customer is its own step.
-- Runs every day at 03:15 Singapore time (19:15 UTC) by Supabase Cron, as "kopi-bot-inbox-retention", so the
-- 7-day cleanup of the bot jobs' run history (20261218100000_bot_hosting.sql) covers it too. Service role only.
-- Returns how many messages went.

-- Every time a chat with the team closed (times only: no text). Filled by the trigger below; service role only.
create table public.inbox_chat_ends (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  contact_id   uuid not null,
  closed_at    timestamptz not null,
  primary key (workspace_id, contact_id, closed_at)
);
alter table public.inbox_chat_ends enable row level security;   -- no policies: service role only
revoke all on public.inbox_chat_ends from anon, authenticated;
grant all on public.inbox_chat_ends to service_role;

-- The chats closed before this migration.
insert into public.inbox_chat_ends(workspace_id, contact_id, closed_at)
  select workspace_id, contact_id, closed_at from public.staff_threads where closed_at is not null
  on conflict do nothing;

create function public._inbox_chat_closed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.closed_at is not null and (tg_op = 'INSERT' or new.closed_at is distinct from old.closed_at) then
    insert into inbox_chat_ends(workspace_id, contact_id, closed_at) values (new.workspace_id, new.contact_id, new.closed_at)
      on conflict do nothing;
  end if;
  -- a reopened chat (staff_reopen_chat sets chat_began_at): its earlier closes no longer end it
  if new.status = 'staff' and new.chat_began_at is not null
     and (tg_op = 'INSERT' or new.chat_began_at is distinct from old.chat_began_at) then
    delete from inbox_chat_ends where workspace_id = new.workspace_id and contact_id = new.contact_id
                                  and closed_at >= new.chat_began_at;
  end if;
  return null;
end $$;
revoke execute on function public._inbox_chat_closed() from public, anon, authenticated;

create trigger staff_threads_inbox_chat_ends
  after insert or update of closed_at, chat_began_at on public.staff_threads
  for each row execute function public._inbox_chat_closed();

create function public.inbox_retention_sweep() returns int
language plpgsql security definer set search_path = public as $$
declare n int; more int;
begin
  -- the closes 12 months ago or more: the messages up to the last of them go, per parent
  with ended as (
    delete from inbox_chat_ends e where e.closed_at <= now() - interval '12 months'
    returning e.workspace_id, e.contact_id, e.closed_at
  ), last as (
    select workspace_id, contact_id, max(closed_at) as closed_at from ended group by workspace_id, contact_id
  )
  delete from messages m
   using last l
   where m.workspace_id = l.workspace_id and m.contact_id = l.contact_id and m.created_at <= l.closed_at;
  get diagnostics n = row_count;
  -- 12 months old and in no chat that is open or closed less than 12 months ago (written after the last close, or
  -- with no chat row): it goes too
  delete from messages m
   where m.created_at <= now() - interval '12 months'
     and not exists (select 1 from inbox_chat_ends e where e.workspace_id = m.workspace_id
                       and e.contact_id = m.contact_id and e.closed_at >= m.created_at)
     and not exists (select 1 from staff_threads t where t.workspace_id = m.workspace_id
                       and t.contact_id = m.contact_id and t.status = 'staff'
                       and m.created_at >= coalesce(t.chat_began_at, t.handed_off_at));
  get diagnostics more = row_count;
  n := n + more;
  -- A chat reopened or handed over again meanwhile has status 'staff' and is left alone: the delete re-checks the
  -- row after any update that came first.
  delete from staff_threads t
   where t.status = 'bot' and t.closed_at is not null and t.closed_at <= now() - interval '12 months';
  return n;
end $$;

revoke execute on function public.inbox_retention_sweep() from public, anon, authenticated;
grant execute on function public.inbox_retention_sweep() to service_role;

-- cron.schedule with a name replaces a job of that name.
select cron.schedule('kopi-bot-inbox-retention', '15 19 * * *', $cron$select public.inbox_retention_sweep()$cron$);

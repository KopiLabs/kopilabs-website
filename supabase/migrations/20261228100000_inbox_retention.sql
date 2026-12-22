-- Inbox retention: 12 months after a chat with the team closed, its messages and its staff_threads row are deleted.
-- Draft for Rif to decide (kopilabs-website#51's Inbox; the bot's privacy notice v7). The notice v7 is to say that a
-- parent's messages to the team and the team's replies are "kept for up to 12 months after the chat ends, then
-- deleted"; this is what deletes them. It has to be live before that notice is, and before the bot saves any
-- parent message for the Inbox (it saves none until v7).
--
-- What goes, per business and parent (workspace_id and contact_id together, never one without the other), once the
-- chat closed (staff_threads.status 'bot', closed_at) at least 12 months ago:
--   - the messages ('in' and 'out') written up to the moment it closed;
--   - its staff_threads row. That row holds ids, times and the reason only (no message text). A parent with no row
--     is with the bot, like one who never asked for the team; the next "talk to staff" makes a new row.
-- What stays:
--   - an open chat (status 'staff'), however old, and a reopened one: all of it, until 12 months after it closes;
--   - messages written after the chat closed, and every other parent's;
--   - everything else about the parent (contact, bookings, consent, invoices). Erasing a customer is its own step.
-- Runs every day at 03:15 Singapore time (19:15 UTC) by Supabase Cron, as "kopi-bot-inbox-retention", so the
-- 7-day cleanup of the bot jobs' run history (20261218100000_bot_hosting.sql) covers it too. Service role only.
-- Returns how many messages went.

create function public.inbox_retention_sweep() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  -- A chat reopened or handed over again meanwhile has status 'staff' and is left alone: the delete re-checks the
  -- row after any update that came first.
  with closed as (
    delete from staff_threads t
     where t.status = 'bot' and t.closed_at is not null and t.closed_at <= now() - interval '12 months'
    returning t.workspace_id, t.contact_id, t.closed_at
  )
  delete from messages m
   using closed c
   where m.workspace_id = c.workspace_id and m.contact_id = c.contact_id and m.created_at <= c.closed_at;
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.inbox_retention_sweep() from public, anon, authenticated;
grant execute on function public.inbox_retention_sweep() to service_role;

-- cron.schedule with a name replaces a job of that name.
select cron.schedule('kopi-bot-inbox-retention', '15 19 * * *', $cron$select public.inbox_retention_sweep()$cron$);

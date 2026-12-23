-- A lesson moved to a new time gets its reminders again, for the new time.
-- reschedule_booking clears bookings.reminded when start_at changes, but the bot's reminder_claims (one row per
-- booking, hour and chat, 20261218100000_bot_hosting.sql; no start time in the key) stayed, so
-- bot_due_reminder_targets left every recipient out: a lesson moved after its 24 h reminder never got one for the
-- new time. This also covers a move that doesn't go through reschedule_booking (bookings.reminded cleared too).
-- Add-only: one trigger function and one trigger on bookings; no table, column, policy or existing function changes.
create function public._bot_reminders_follow_start() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from reminder_claims where booking_id = new.id;
  new.reminded := '{}';
  return new;
end $$;

revoke execute on function public._bot_reminders_follow_start() from public, anon, authenticated;

create trigger bookings_reminders_follow_start
  before update of start_at on public.bookings
  for each row when (new.start_at is distinct from old.start_at)
  execute function public._bot_reminders_follow_start();

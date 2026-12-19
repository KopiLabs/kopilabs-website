# For Rif: close part of a day

**Please add the database change below before merging the `web/closed-hours` branch.** Delete this file once it's in.

## Why

Closed days on the calendar now offers "All day" or "Part of the day" with a start and end time. The screens are done. The live database can only store whole days, so "Part of the day" shows "isn't switched on yet" and closes nothing. "All day" works with or without this change.

## What it changes

- `closed_days` gets two optional columns, `start_time` and `end_time`. Both empty means all day.
- `close_day` gets two optional inputs, `p_start` and `p_end`. The old three-input call still works. The old function is dropped first, because keeping both would make that call ambiguous.
- No booking function changes. The engine already follows an `off` row that has times.

## Checked on a local copy only

- The new test passes, and so do all the existing database tests.
- On the dashboard, closing Monday 1 pm to 6 pm removed the 4:10 pm slot, and reopening brought it back.
- Not tested in Telegram.

## To do

1. Review the migration and add it to `supabase/migrations/`. The number is a suggestion: it comes after the ones on the bot branches (`20261219130000` to `20261219150000`).
2. Add the test to `supabase/tests/closed_hours.sql`.
3. Update the `closed_days` rows in `docs/BACKEND.md`.
4. Apply it to the live database, then merge the branch. No dashboard change is needed after that.

## Migration: `20261219160000_closed_hours.sql`

```sql
-- DRAFT for Rif to review. Close part of a day (e.g. 1 pm to 6 pm), not only the whole day.
-- The booking engine already honours an 'off' row with a start and end time, so no booking function is changed.
-- closed_days gets two nullable columns (both empty = all day, as today) and close_day gets two optional arguments.
-- The dashboard's existing three-argument call keeps working. reopen_day is unchanged. Still one closure per day.

alter table public.closed_days
  add column start_time time,
  add column end_time   time,
  add constraint closed_days_hours check ((start_time is null and end_time is null) or (start_time is not null and end_time is not null and start_time < end_time));

-- Dropped, not replaced: a second close_day with more arguments beside the old one would make the three-argument call ambiguous.
drop function public.close_day(uuid, date, text);

-- Returns how many bookings are already in the closed time, so the screen can warn.
create function public.close_day(p_workspace uuid, p_day date, p_reason text default null, p_start time default null, p_end time default null) returns int
language plpgsql security definer set search_path = public as $$
declare tz text; cid uuid; n int;
begin
  if not public.is_staff(p_workspace) then raise exception 'Only the owner or admin can close a day' using hint = 'not_allowed'; end if;
  select coalesce(timezone, 'Asia/Singapore') into tz from workspaces where id = p_workspace;
  if p_day is null or p_day < (now() at time zone tz)::date then raise exception 'Pick today or a later day' using hint = 'past'; end if;
  if p_day > (now() at time zone tz)::date + 730 then raise exception 'That is too far ahead' using hint = 'too_far'; end if;
  if (p_start is null) <> (p_end is null) or p_start >= p_end then raise exception 'The end must be after the start' using hint = 'time'; end if;
  if exists (select 1 from closed_days where workspace_id = p_workspace and day = p_day) then raise exception 'That day is already closed' using hint = 'already'; end if;
  if (select count(*) from closed_days where workspace_id = p_workspace and day >= (now() at time zone tz)::date) >= 200 then
    raise exception 'Too many closed days ahead' using hint = 'too_many';
  end if;
  insert into closed_days(workspace_id, day, reason, start_time, end_time)
  values (p_workspace, p_day, nullif(trim(coalesce(p_reason, '')), ''), p_start, p_end) returning id into cid;
  insert into availability_exceptions(workspace_id, provider_id, day, kind, start_time, end_time, closed_day_id)
  select p_workspace, p.id, p_day, 'off', p_start, p_end, cid from providers p
   where p.workspace_id = p_workspace and p.active;      -- also for someone already on leave: removing that leave must not open a closed day
  select count(*) into n from bookings b
   where b.workspace_id = p_workspace and b.status = 'confirmed'
     and case when p_start is null then (b.start_at at time zone tz)::date = p_day
              else b.start_at < (p_day + p_end) at time zone tz and b.end_at > (p_day + p_start) at time zone tz end;
  return n;
end $$;

revoke execute on function public.close_day(uuid, date, text, time, time) from public, anon;
grant execute on function public.close_day(uuid, date, text, time, time) to authenticated, service_role;
```

## Test: `closed_hours.sql`

```sql
-- closed_hours: closing part of a day blocks only those hours in the real bookable-times engine, counts only bookings that overlap,
-- refuses bad times, and reopening gives the hours back. The old three-argument call still closes the whole day. Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid');
insert into public.workspaces(id, name) values ('10000000-0000-0000-0000-00000000000a', 'A');
insert into public.members(workspace_id, user_id, role) values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner');
insert into public.providers(id, workspace_id, name, active) values ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'P1', true);
insert into public.services(id, workspace_id, name, duration_min, active) values ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'S', 60, true);
insert into public.provider_services(provider_id, service_id) values ('20000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a');
insert into public.availability_rules(workspace_id, provider_id, weekday, start_time, end_time)
select '10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000a', d, '09:00', '18:00' from generate_series(0, 6) d;
insert into public.bookings(workspace_id, provider_id, status, source, mode, start_at, end_at, student_name)
select '10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000a', 'confirmed', 'crm', 'centre',
       (current_date + 10 + t) at time zone 'Asia/Singapore', (current_date + 10 + t + interval '1 hour') at time zone 'Asia/Singapore', 'X'
from unnest(array['10:00', '12:00', '15:00']::time[]) t;      -- before; ends exactly when the closure starts; inside

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; s uuid := '30000000-0000-0000-0000-00000000000a'; n int; free int; bad text;
begin
  select count(*) into free from public._bookable_times_all(s, current_date + 11, current_date + 11);
  if free <> 9 then raise exception 'FAIL: expected 9 free hours before closing, got %', free; end if;
  n := public.close_day(w, current_date + 10, 'Training', '13:00', '18:00');
  if n <> 1 then raise exception 'FAIL: only the 3 pm booking is inside the closed hours, got %', n; end if;
  perform public.close_day(w, current_date + 11, null, '13:00', '18:00');
  select string_agg(to_char(start_at at time zone 'Asia/Singapore', 'HH24:MI'), ',' order by start_at) into bad from public._bookable_times_all(s, current_date + 11, current_date + 11);
  if bad is distinct from '09:00,10:00,11:00,12:00' then raise exception 'FAIL: wrong hours left open: %', bad; end if;
  perform public.reopen_day(w, current_date + 11);
  select count(*) into free from public._bookable_times_all(s, current_date + 11, current_date + 11);
  if free <> 9 then raise exception 'FAIL: reopening should give the hours back, got %', free; end if;
  perform public.close_day(p_workspace => w, p_day => current_date + 11, p_reason => null);      -- the old call
  if exists (select 1 from public._bookable_times_all(s, current_date + 11, current_date + 11)) then raise exception 'FAIL: whole day should be closed'; end if;
  begin perform public.close_day(w, current_date + 12, null, '18:00', '13:00'); raise exception 'FAIL: end before start';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.close_day(w, current_date + 12, null, '13:00', null); raise exception 'FAIL: start without end';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
select 'PASS';
rollback;
```

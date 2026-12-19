-- Close part of a day (e.g. 1 pm to 6 pm), not only the whole day.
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

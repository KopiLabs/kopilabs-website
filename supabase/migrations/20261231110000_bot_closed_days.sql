-- bot_closed_days: which days (or hours) a business is closed, so the bot can say why there are no times.
-- Closing a day already takes its times away everywhere (closed_days, closed_hours); until now the bot could not tell a
-- closed day from a full one.
-- Add-only: one new function, read only, service role only; no table, column, policy or existing function changes.
-- start_time and end_time are both null when the whole day is closed. The reason staff typed is NOT returned: it can be
-- private, and the bot never shows it.
create function public.bot_closed_days(p_workspace uuid, p_from date, p_to date)
returns table(day date, start_time time, end_time time)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception 'Date range must be 0-62 days';
  end if;
  return query
  select c.day, c.start_time, c.end_time from closed_days c
   where c.workspace_id = p_workspace and c.day between p_from and p_to
   order by c.day;
end $$;

revoke execute on function public.bot_closed_days(uuid, date, date) from public, anon, authenticated;
grant execute on function public.bot_closed_days(uuid, date, date) to service_role;

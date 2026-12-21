-- bot_due_tomorrow_summaries: "Tomorrow at a glance", sent to staff the evening before (the landing page's wording).
-- The same rows as bot_due_daily_summaries, for TOMORROW in the business's time zone, due from
-- settings.tomorrow_summary_time (default 20:00; the dashboard doesn't edit it, like daily_summary_time).
-- Admin: one row per admin chat, even when tomorrow has no lessons. Tutor: one row per linked tutor chat, only if they
-- teach tomorrow, with their own lessons only.
-- Logged once with the existing bot_mark_summary_sent(workspace, tomorrow): the next morning's bot_due_daily_summaries
-- then finds that day sent and stays quiet, so the 08:00 "today" summary is only the fallback when the evening one
-- never went out.
-- Add only: one new function, read only; no table, column or existing function changes. Service role only.

create function public.bot_due_tomorrow_summaries(p_now timestamptz default now())
returns table(workspace_id uuid, day date, audience text, provider_id uuid, channel_id uuid, channel_type text, chat_id text,
              lessons jsonb, new_leads int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  return query
  with w as (
    select ws.id as wid, (p_now at time zone ws.timezone)::date + 1 as d, ws.timezone as tz
    from workspaces ws
    where (p_now at time zone ws.timezone)::time >= coalesce((ws.settings->>'tomorrow_summary_time')::time, '20:00'::time)
      and not exists (select 1 from summary_log sl
                      where sl.workspace_id = ws.id and sl.day = (p_now at time zone ws.timezone)::date + 1)
  ), l as (
    select w.wid, b.provider_id, b.start_at,
           jsonb_build_object('start_at', b.start_at, 'end_at', b.end_at, 'service', s.name, 'provider', p.name,
                              'student', b.student_name, 'parent', c.name, 'mode', b.mode) as j
    from w
    join bookings b on b.workspace_id = w.wid and b.status = 'confirmed'
                   and b.start_at >= (w.d::timestamp at time zone w.tz)
                   and b.start_at <  ((w.d + 1)::timestamp at time zone w.tz)
    left join services s on s.id = b.service_id
    left join providers p on p.id = b.provider_id
    left join contacts c on c.id = b.parent_contact_id
  )
  select w.wid, w.d, 'admin'::text, null::uuid, t.channel_id, t.channel_type, t.chat_id,
         coalesce((select jsonb_agg(l.j order by l.start_at) from l where l.wid = w.wid), '[]'::jsonb),
         (select count(*)::int from leads x where x.workspace_id = w.wid and x.stage = 'new')
  from w cross join lateral public._notification_targets(w.wid, 'admin', null, null) t
  union all
  select w.wid, w.d, 'provider'::text, cl.provider_id, ch.id, ch.type, cl.chat_id,
         (select jsonb_agg(l.j order by l.start_at) from l where l.wid = w.wid and l.provider_id = cl.provider_id),
         0
  from w
  join chat_links cl on cl.workspace_id = w.wid and cl.role = 'tutor' and cl.provider_id is not null
  join channels ch on ch.id = cl.channel_id and ch.status = 'active'
  where exists (select 1 from l where l.wid = w.wid and l.provider_id = cl.provider_id);
end $$;

-- Grants travel with the migration (20261220100000_tighten_grants): the bot only, never the browser.
revoke execute on function public.bot_due_tomorrow_summaries(timestamptz) from public, anon, authenticated;
grant execute on function public.bot_due_tomorrow_summaries(timestamptz) to service_role;

-- Trial follow-up: after an attended trial the bot asks the parent ONCE if they'd like regular lessons, and only if they
-- said yes to that when they booked. OFF for every business: nothing is saved or sent unless workspaces.settings has
-- "trial_followup": true. It stays off until the lawyer has looked at it (asked and answered in GitHub issue 26).
--
-- One new table and four functions, service role only (the bot). No existing table, policy or function changes.
--   bot_save_followup_permission  may the bot ask? then: the parent's yes or no, with a hash of the exact words they saw
--   bot_claim_trial_followups     the ones due now, each given to one caller only
--   bot_release_trial_followup    the message clearly never reached the chat: try again later
--   bot_answer_trial_followup     the button the parent tapped
--
-- The table holds ids, times and choices: no message text, no names, no phone numbers. Rows go when the customer is
-- deleted (erase_customer deletes the contact, and these rows go with it). Rows outlive a deleted booking, so a
-- "don't ask again" is never lost.

create table public.trial_followups (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces(id) on delete cascade,
  contact_id      uuid not null references public.contacts(id) on delete cascade,        -- the parent
  booking_id      uuid unique references public.bookings(id) on delete set null,         -- the trial
  permission      boolean not null,
  permission_at   timestamptz not null default now(),
  permission_hash text not null check (permission_hash ~ '^[0-9a-f]{64}$'),              -- sha256 of the question they saw
  sent_at         timestamptz,       -- claimed for sending; at most one message per trial
  released_at     timestamptz,       -- the last send that never reached the chat
  answer          text check (answer in ('sign_up', 'question', 'not_now', 'stop')),     -- the latest tap
  answered_at     timestamptz,
  stopped_at      timestamptz        -- "don't ask again": kept even if they tap another button later
);
create index trial_followups_contact_idx on public.trial_followups(workspace_id, contact_id);
create index trial_followups_due_idx on public.trial_followups(booking_id) where permission and sent_at is null;
alter table public.trial_followups enable row level security;      -- no policies: service role only
revoke all on public.trial_followups from public, anon, authenticated;
grant all on public.trial_followups to service_role;

-- p_ok null: nothing is saved, it only says whether the bot may ask ('ask').
-- p_ok true/false: the parent's answer, saved ('saved'). They can change it until the message has gone ('kept').
-- 'off': the business hasn't turned this on. 'stopped': this parent said don't ask again.
-- 'not_found': not this parent's trial in this business, or it was cancelled.
create function public.bot_save_followup_permission(p_workspace uuid, p_contact uuid, p_booking uuid, p_ok boolean,
                                                    p_text_hash text default null) returns text
language plpgsql security definer set search_path = public as $$
declare agreed timestamptz;
begin
  if not exists (select 1 from workspaces w where w.id = p_workspace and w.settings->'trial_followup' = 'true'::jsonb) then
    return 'off'; end if;
  select c.consent_at into agreed from contacts c where c.id = p_contact and c.workspace_id = p_workspace and c.kind = 'parent';
  if not found then return 'not_found'; end if;
  if agreed is null then raise exception 'Consent is required' using hint = 'consent_required'; end if;
  if not exists (select 1 from bookings b join services s on s.id = b.service_id and s.is_trial
                  where b.id = p_booking and b.workspace_id = p_workspace and b.parent_contact_id = p_contact
                    and b.status in ('confirmed', 'attended')) then return 'not_found'; end if;
  if exists (select 1 from trial_followups f where f.workspace_id = p_workspace and f.contact_id = p_contact
              and f.stopped_at is not null) then return 'stopped'; end if;
  if p_ok is null then
    return case when exists (select 1 from trial_followups f where f.booking_id = p_booking) then 'kept' else 'ask' end;
  end if;
  if coalesce(p_text_hash, '') !~ '^[0-9a-f]{64}$' then raise exception 'Text hash is required' using hint = 'bad_hash'; end if;
  insert into trial_followups as f (workspace_id, contact_id, booking_id, permission, permission_hash)
  values (p_workspace, p_contact, p_booking, p_ok, p_text_hash)
  on conflict (booking_id) do update
    set permission = excluded.permission, permission_at = now(), permission_hash = excluded.permission_hash
    where f.sent_at is null and f.workspace_id = p_workspace and f.contact_id = p_contact;
  return case when found then 'saved' else 'kept' end;
end $$;

-- The follow-ups to send now. Every row returned is this caller's: sent_at is set as it is handed out, so a second
-- server never gets it. If the caller dies before sending, that parent isn't asked: a missed message is better than two.
-- Only when: the business has it on; the trial is marked attended; the parent said yes for it, never said stop and has
-- agreed to the privacy notice; the child has no regular (non-trial) booking since; the parent isn't talking to staff;
-- it is 11am to 8pm there, 1 to 5 days after the trial. Telegram only, one chat per parent (the last one used).
-- for_self: the person who booked is the student.
-- p_bots: the Telegram bot ids the caller runs (channels.external_id); a message through any other bot is left for its
-- own server. Null = every bot.
create function public.bot_claim_trial_followups(p_bots text[] default null, p_now timestamptz default now())
returns table(booking_id uuid, workspace_id uuid, contact_id uuid, channel_id uuid, channel_type text, chat_id text,
              service_name text, student_name text, for_self boolean, start_at timestamptz)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  return query
  with due as (
    select f.id as fid, t.channel_id as chan, t.chat_id as chat, s.name as sname, st.name as stname,
           lower(st.name) = lower(p.name) as own, b.start_at as at
    from trial_followups f
    join workspaces w on w.id = f.workspace_id and w.settings->'trial_followup' = 'true'::jsonb
    join bookings b on b.id = f.booking_id and b.workspace_id = f.workspace_id and b.parent_contact_id = f.contact_id
                   and b.status = 'attended'
    join services s on s.id = b.service_id and s.is_trial
    join contacts p on p.id = f.contact_id and p.workspace_id = f.workspace_id and p.consent_at is not null and p.status <> 'left'
    join contacts st on st.id = b.student_contact_id and st.workspace_id = f.workspace_id   -- an erased child has none
    cross join lateral (
      select ch.id as channel_id, ch.external_id, cl.chat_id from chat_links cl
      join channels ch on ch.id = cl.channel_id and ch.type = 'telegram' and ch.status = 'active'
      where cl.workspace_id = f.workspace_id and p.channel = 'telegram' and cl.chat_id = p.chat_id
      order by cl.last_used_at desc nulls last limit 1
    ) t
    where f.permission and f.sent_at is null and (p_bots is null or t.external_id = any (p_bots))
      and (f.released_at is null or f.released_at < now() - interval '5 minutes')
      and (p_now at time zone w.timezone)::time >= '11:00' and (p_now at time zone w.timezone)::time < '20:00'
      and (p_now at time zone w.timezone)::date - (b.start_at at time zone w.timezone)::date between 1 and 5
      and not exists (select 1 from trial_followups x where x.workspace_id = f.workspace_id and x.contact_id = f.contact_id
                       and x.stopped_at is not null)
      and not exists (select 1 from staff_threads h where h.workspace_id = f.workspace_id and h.contact_id = f.contact_id
                       and h.status = 'staff')
      and not exists (select 1 from bookings r left join services rs on rs.id = r.service_id
                       where r.workspace_id = f.workspace_id and r.student_contact_id = b.student_contact_id
                         and r.status <> 'cancelled' and not coalesce(rs.is_trial, false)
                         and (r.created_at > b.created_at or r.start_at > b.start_at))
    order by f.released_at nulls first, b.start_at
    limit 50
    for update of f skip locked
  ), mine as (
    update trial_followups f set sent_at = now() from due where f.id = due.fid and f.sent_at is null
    returning f.id as fid, f.booking_id as bid, f.workspace_id as wid, f.contact_id as cid
  )
  select m.bid, m.wid, m.cid, d.chan, 'telegram'::text, d.chat, d.sname, d.stname, d.own, d.at
  from mine m join due d on d.fid = m.fid order by d.at;
end $$;

-- Only when the message clearly never reached the chat, or was not tried. It is due again after 5 minutes, while the
-- 5 days last. True if a claim was undone; never once the parent has answered.
create function public.bot_release_trial_followup(p_workspace uuid, p_booking uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update trial_followups set sent_at = null, released_at = now()
   where workspace_id = p_workspace and booking_id = p_booking and sent_at is not null and answer is null and stopped_at is null;
  return found;
end $$;

-- The button the parent tapped: 'saved', 'same' (that was already the answer: a second tap), or 'not_found' (not this
-- parent's follow-up in this business, or no message was sent). The latest tap is the answer; "stop" also stays.
-- p_booking null, with 'stop' only: the parent typed "stop" within 7 days of a follow-up they haven't answered with
-- "sign up" or "ask a question".
-- With the trial it was about, so the bot can tell staff which one (bot_my_bookings has upcoming bookings only).
create function public.bot_answer_trial_followup(p_workspace uuid, p_contact uuid, p_booking uuid, p_answer text)
returns table(result text, service_name text, student_name text, start_at timestamptz)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare r trial_followups; v_result text := 'same';
begin
  if p_answer is null or p_answer not in ('sign_up', 'question', 'not_now', 'stop') then
    raise exception 'Unknown answer' using hint = 'bad_answer'; end if;
  if p_booking is null and p_answer <> 'stop' then raise exception 'Which trial?' using hint = 'bad_answer'; end if;
  select f.* into r from trial_followups f
   where f.workspace_id = p_workspace and f.contact_id = p_contact and f.sent_at is not null
     and case when p_booking is not null then f.booking_id = p_booking
              else f.sent_at > now() - interval '7 days' and coalesce(f.answer, 'stop') in ('not_now', 'stop') end
   order by f.sent_at desc limit 1
   for update;
  if not found then return query select 'not_found'::text, null::text, null::text, null::timestamptz; return; end if;
  if r.answer is distinct from p_answer then
    update trial_followups set answer = p_answer, answered_at = now(),
                               stopped_at = case when p_answer = 'stop' then coalesce(stopped_at, now()) else stopped_at end
     where id = r.id;
    v_result := 'saved';
  end if;
  return query
  select v_result, s.name, coalesce(st.name, b.student_name), b.start_at
    from (select 1) one
    left join bookings b on b.id = r.booking_id and b.workspace_id = p_workspace
    left join services s on s.id = b.service_id and s.workspace_id = p_workspace
    left join contacts st on st.id = b.student_contact_id and st.workspace_id = p_workspace;
end $$;

revoke execute on function public.bot_save_followup_permission(uuid, uuid, uuid, boolean, text),
  public.bot_claim_trial_followups(text[], timestamptz), public.bot_release_trial_followup(uuid, uuid),
  public.bot_answer_trial_followup(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.bot_save_followup_permission(uuid, uuid, uuid, boolean, text),
  public.bot_claim_trial_followups(text[], timestamptz), public.bot_release_trial_followup(uuid, uuid),
  public.bot_answer_trial_followup(uuid, uuid, uuid, text) to service_role;

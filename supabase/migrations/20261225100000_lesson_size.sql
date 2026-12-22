-- How many people one lesson can hold, and one safe way for staff to change a lesson.
-- 1. bookings.capacity: this lesson's own number of places. Empty = the service's usual number, as before. Everyone in a lesson has the same.
-- 2. Free times respect it. Raising a one-to-one lesson lets STAFF add people; customers (bot, booking page) still can't join it.
-- 3. staff_book takes p_capacity. 4. staff_change_lesson changes service, person, time, length and places in one step, or nothing at all.
-- Nothing changes for bookings without their own number, and every existing call keeps working.

alter table public.bookings add column capacity int check (capacity between 1 and 100);
comment on column public.bookings.capacity is 'Places in this lesson. Empty = services.capacity.';

-- 2. Free times ----------------------------------------------------------------------------------------
-- The current definition, plus: people already in the lesson being changed don't block it (p_ignore), room for several people (p_people),
-- a different length (p_minutes, start times stay on the service's own steps) and the lesson's own number of places.
drop function public._bookable_times_all(uuid, date, date, uuid);
create function public._bookable_times_all(p_service uuid, p_from date, p_to date, p_provider uuid default null,
                                           p_ignore uuid[] default '{}', p_people int default 1, p_capacity int default null, p_minutes int default null)
returns table(provider_id uuid, start_at timestamptz, end_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare s services; tz text; dur interval; wbuf int; buf int; staff boolean := auth.uid() is not null;
begin
  select * into s from services where id = p_service and active;
  if s.id is null then return; end if;
  if auth.uid() is not null and not public.is_member(s.workspace_id) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if p_to < p_from or p_to - p_from > 62 then raise exception 'Date range must be 0-62 days'; end if;
  select w.timezone,
         case when (w.settings->>'buffer_between_bookings_min') ~ '^[0-9]{1,3}$'
              then (w.settings->>'buffer_between_bookings_min')::int else 0 end
    into tz, wbuf from workspaces w where w.id = s.workspace_id;
  dur := make_interval(mins => coalesce(p_minutes, s.duration_min));
  buf := greatest(s.buffer_min, wbuf);

  return query
  with days as (
    select g::date as d from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g
  ), provs as (
    select ps.provider_id from provider_services ps join providers p on p.id = ps.provider_id
    where ps.service_id = s.id and p.active and (p_provider is null or p.id = p_provider)
  ), windows as (
    select pr.provider_id, (days.d + r.start_time) at time zone tz as ws, (days.d + r.end_time) at time zone tz as we
    from provs pr cross join days
    join availability_rules r on r.provider_id = pr.provider_id and r.weekday = extract(dow from days.d)::int
    union all
    select pr.provider_id, (e.day + e.start_time) at time zone tz, (e.day + e.end_time) at time zone tz
    from provs pr join availability_exceptions e
      on e.provider_id = pr.provider_id and e.kind = 'extra' and e.day between p_from and p_to
  ), cands as (
    select w.provider_id, g as st
    from windows w,
      lateral generate_series(w.ws, w.we - dur, make_interval(mins => s.duration_min + buf)) g
  )
  select distinct c.provider_id, c.st, c.st + dur
  from cands c
  cross join lateral (                     -- who is already in this lesson, and its own number of places
    select count(*) as n, max(b.capacity) as places from bookings b
    where b.service_id = s.id and b.provider_id = c.provider_id and b.start_at = c.st
      and b.status in ('confirmed','attended','no_show') and b.id <> all (p_ignore)) l
  where c.st > now()
    and not exists (                       -- leave / blocked time
      select 1 from availability_exceptions e
      where e.provider_id = c.provider_id and e.kind = 'off'
        and ((e.start_time is null and e.day = (c.st at time zone tz)::date)
          or (e.start_time is not null and
              tstzrange((e.day + e.start_time) at time zone tz, (e.day + e.end_time) at time zone tz)
              && tstzrange(c.st, c.st + dur))))
    and not exists (                       -- clashes with a live booking plus that booking's own break
      select 1 from bookings b left join services bs on bs.id = b.service_id
      where b.provider_id = c.provider_id and b.start_at is not null and b.id <> all (p_ignore)
        and b.status in ('confirmed','attended','no_show')
        and tstzrange(b.start_at, b.end_at + make_interval(mins => greatest(coalesce(bs.buffer_min, 0), wbuf)))
            && tstzrange(c.st, c.st + dur + make_interval(mins => buf))
        and not (b.service_id = s.id and b.start_at = c.st        -- the same lesson, when it is a group others may join
                 and coalesce(l.places, s.capacity) > 1 and (s.capacity > 1 or staff)))
    and l.n + p_people <= coalesce(l.places, case when l.n = 0 then p_capacity end, s.capacity)      -- still has places
  order by 2, 1;
end $$;
revoke execute on function public._bookable_times_all(uuid, date, date, uuid, uuid[], int, int, int) from public, anon, authenticated;
grant execute on function public._bookable_times_all(uuid, date, date, uuid, uuid[], int, int, int) to service_role;

-- Whoever joins a lesson gets that lesson's number of places, whichever way the booking is made.
create function public.bookings_join_size() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.capacity is null then
    select max(b.capacity) into new.capacity from bookings b
     where b.provider_id = new.provider_id and b.start_at = new.start_at and b.service_id = new.service_id
       and b.status in ('confirmed','attended','no_show');
  end if;
  if new.capacity is not null then new.exclusive := new.capacity = 1; end if;
  return new;
end $$;
revoke execute on function public.bookings_join_size() from public, anon, authenticated;
create trigger bookings_join_size_trg before insert on public.bookings
  for each row when (new.service_id is not null and new.provider_id is not null and new.start_at is not null)
  execute function public.bookings_join_size();

-- Moving ONE booking: the current definition, plus the number of places. It takes the places of the lesson it joins; someone alone in their
-- lesson keeps their own number; someone leaving a group goes back to the service's usual number.
create or replace function public.reschedule_booking(p_booking uuid, p_new_start timestamptz, p_enforce_cutoff boolean default true, p_actor text default null)
returns text language plpgsql security definer set search_path = public as $$
declare b bookings; b2 bookings; s services; tz text; d date; cutoff int; actor text; places int; mates int;
begin
  select * into b from bookings where id = p_booking and status = 'confirmed';
  if b.id is null then return 'not_found'; end if;
  if b.start_at is null or b.service_id is null then return 'legacy'; end if;
  if auth.uid() is not null and not (public.can_serve(b.workspace_id) or public.is_own_provider(b.provider_id))
    then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if auth.uid() is null and p_enforce_cutoff then
    select coalesce((settings->>'cancel_cutoff_hours')::int, 24) into cutoff from workspaces where id = b.workspace_id;
    if b.start_at - now() < make_interval(hours => cutoff) then return 'too_late'; end if;
  end if;
  actor := coalesce(p_actor, case
    when auth.uid() is not null then case when public.can_serve(b.workspace_id) then 'staff' else 'provider' end
    when p_enforce_cutoff then 'parent' else 'staff' end);

  perform pg_advisory_xact_lock(hashtextextended(b.provider_id::text, 0));
  select * into s from services where id = b.service_id;
  select timezone into tz from workspaces where id = b.workspace_id;
  d := (p_new_start at time zone tz)::date;

  select count(*), max(x.capacity) into mates, places from bookings x
   where x.service_id = b.service_id and x.provider_id = b.provider_id and x.start_at = p_new_start and x.id <> b.id
     and x.status in ('confirmed','attended','no_show');
  if mates = 0 and not exists (select 1 from bookings x where x.service_id = b.service_id and x.provider_id = b.provider_id
       and x.start_at = b.start_at and x.id <> b.id and x.status in ('confirmed','attended','no_show')) then places := b.capacity; end if;

  perform set_config('kopi.silent', '1', true);
  update bookings set status = 'cancelled' where id = b.id;
  if not exists (select 1 from public.bookable_times(b.service_id, d, d, b.provider_id) t where t.start_at = p_new_start) then
    update bookings set status = 'confirmed' where id = b.id;
    perform set_config('kopi.silent', '', true);
    return 'unavailable';
  end if;
  begin
    update bookings
       set status = 'confirmed', start_at = p_new_start, capacity = places, exclusive = coalesce(places, s.capacity) = 1,
           end_at = p_new_start + make_interval(mins => s.duration_min), reminded = '{}', changed_by = actor
     where id = b.id;
  exception when exclusion_violation then
    update bookings set status = 'confirmed' where id = b.id;
    perform set_config('kopi.silent', '', true);
    return 'unavailable';
  end;
  perform set_config('kopi.silent', '', true);
  select * into b2 from bookings where id = b.id;
  perform public._notify_booking('booking_rescheduled', b2, actor, jsonb_build_object('old_start', b.start_at));
  return 'rescheduled';
end $$;

-- 3. A new booking with its own number of places ---------------------------------------------------------
drop function public.staff_book(uuid, uuid, uuid, timestamptz, text, text, text, text);
create function public.staff_book(p_workspace uuid, p_service uuid, p_provider uuid, p_start timestamptz,
                                  p_name text, p_phone text default null, p_email text default null, p_student_name text default null,
                                  p_capacity int default null)
returns table(booking_id uuid, client_on_bot boolean)
language plpgsql security definer set search_path = public as $$
declare s services; v_name text := trim(coalesce(p_name, '')); v_phone text := trim(coalesce(p_phone, ''));
        pk text := nullif(public.phone_key(p_phone), '');
        v_email text := nullif(trim(coalesce(p_email, '')), '');
        v_student text; parent uuid; stu uuid; b uuid; on_bot boolean;
begin
  if auth.uid() is null or not (public.can_serve(p_workspace) or public.is_own_provider(p_provider)) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if v_name = '' or length(v_name) > 80 then raise exception 'A name is required'; end if;
  v_student := coalesce(nullif(trim(coalesce(p_student_name, '')), ''), v_name);
  if length(v_student) > 80 then raise exception 'Name is too long'; end if;
  if v_phone <> '' and (pk is null or length(pk) < 8 or length(pk) > 15) then raise exception 'Phone number looks wrong'; end if;
  if v_email is not null and (length(v_email) > 120 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then raise exception 'Email looks wrong'; end if;
  if p_capacity is not null and p_capacity not between 1 and 100 then raise exception 'Places must be 1 to 100' using hint = 'bad_capacity'; end if;

  select * into s from services where id = p_service and workspace_id = p_workspace and active;
  if s.id is null then return; end if;
  if not exists (select 1 from providers where id = p_provider and workspace_id = p_workspace and active) then return; end if;

  -- too few places for the people already in that lesson
  if p_capacity is not null and (select count(*) from bookings x where x.service_id = p_service and x.provider_id = p_provider and x.start_at = p_start
       and x.status in ('confirmed','attended','no_show')) >= p_capacity then return; end if;

  -- the same person: by phone when there is one, else by exact name among contacts with no phone
  select c.id into parent from contacts c
   where c.workspace_id = p_workspace and c.kind = 'parent'
     and ((pk is not null and c.phone_key = pk) or (pk is null and coalesce(c.phone_key, '') = '' and lower(c.name) = lower(v_name)))
   order by (c.chat_id is not null) desc, c.created_at limit 1;
  if parent is null then
    insert into contacts(workspace_id, kind, name, phone, email, channel)
    values (p_workspace, 'parent', v_name, v_phone, coalesce(v_email, ''), 'crm') returning id into parent;
  elsif v_email is not null then
    update contacts set email = case when email = '' then v_email else email end where id = parent;
  end if;

  select c.id into stu from contacts c
   where c.workspace_id = p_workspace and c.kind = 'student' and c.parent_id = parent and lower(c.name) = lower(v_student);
  if stu is null then
    insert into contacts(workspace_id, kind, name, parent_id) values (p_workspace, 'student', v_student, parent) returning id into stu;
  end if;

  b := public.book_service(p_service, p_provider, p_start, v_student, '', 'centre', stu, parent, null, 'crm');
  if b is null then return; end if;
  if p_capacity is not null and not s.is_trial then -- for everyone in the lesson
    update bookings x set capacity = nullif(p_capacity, s.capacity), exclusive = p_capacity = 1
     where x.service_id = p_service and x.provider_id = p_provider and x.start_at = p_start and x.status in ('confirmed','attended','no_show');
  end if;
  select (chat_id is not null) into on_bot from contacts where id = parent;
  return query select b, coalesce(on_bot, false);
end $$;
revoke execute on function public.staff_book(uuid, uuid, uuid, timestamptz, text, text, text, text, int) from public, anon;
grant execute on function public.staff_book(uuid, uuid, uuid, timestamptz, text, text, text, text, int) to authenticated, service_role;

-- 4. Change a whole lesson ------------------------------------------------------------------------------
-- Where a lesson could start between two days, if it had this service, person, length and number of places. Its own bookings don't block it.
create function public.lesson_times(p_bookings uuid[], p_service uuid, p_provider uuid, p_from date, p_to date, p_minutes int default null, p_capacity int default null)
returns table(start_at timestamptz) language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or coalesce(cardinality(p_bookings), 0) = 0
     or exists (select 1 from unnest(p_bookings) i left join bookings b on b.id = i
                where b.id is null or not (public.can_serve(b.workspace_id) or public.is_own_provider(b.provider_id)))
    then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  return query select t.start_at from public._bookable_times_all(p_service, p_from, p_to, p_provider, p_bookings, cardinality(p_bookings), p_capacity, p_minutes) t;
end $$;
revoke execute on function public.lesson_times(uuid[], uuid, uuid, date, date, int, int) from public, anon;
grant execute on function public.lesson_times(uuid[], uuid, uuid, date, date, int, int) to authenticated, service_role;

-- p_bookings is everyone in the lesson. Answers: changed (nobody is told), moved (new time or person: everyone is told), or why nothing changed:
-- not_found, stale (somebody else is in this lesson now), unavailable (not a free time), clash (the length runs into another booking),
-- full (too few places), not_eligible (the service isn't for this level).
create function public.staff_change_lesson(p_bookings uuid[], p_service uuid, p_provider uuid, p_start timestamptz, p_minutes int, p_capacity int default null)
returns text language plpgsql security definer set search_path = public as $$
declare o bookings; b bookings; s services; n int := coalesce(cardinality(p_bookings), 0); tz text; d date; ends timestamptz; actor text;
        places int; mates int; mates_places int; moves boolean; pl jsonb;
begin
  if auth.uid() is null then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if n = 0 or n > 100 or n <> (select count(distinct i) from unnest(p_bookings) i) then return 'not_found'; end if;
  select * into o from bookings where id = p_bookings[1];
  if o.id is null or o.provider_id is null or o.service_id is null or o.start_at is null then return 'not_found'; end if;
  if not (public.can_serve(o.workspace_id) or (public.is_own_provider(o.provider_id) and public.is_own_provider(p_provider)))
    then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if p_minutes is null or p_minutes not between 5 and 720 then raise exception 'Length must be 5 to 720 minutes'; end if;
  if p_capacity is not null and p_capacity not between 1 and 100 then raise exception 'Places must be 1 to 100' using hint = 'bad_capacity'; end if;

  -- one change at a time for each person, always in the same order; then read again, now that nobody else can change it
  perform pg_advisory_xact_lock(hashtextextended(x::text, 0)) from (select distinct unnest(array[o.provider_id, p_provider]) as x order by 1) q;
  select * into o from bookings where id = p_bookings[1];
  if (select count(*) from bookings x where x.id = any (p_bookings) and x.status = 'confirmed' and x.workspace_id = o.workspace_id
        and x.service_id = o.service_id and x.provider_id = o.provider_id and x.start_at = o.start_at) <> n then return 'not_found'; end if;
  if exists (select 1 from bookings x where x.service_id = o.service_id and x.provider_id = o.provider_id and x.start_at = o.start_at
        and x.status in ('confirmed','attended','no_show') and x.id <> all (p_bookings)) then return 'stale'; end if;

  select * into s from services where id = p_service and workspace_id = o.workspace_id;
  if s.id is null or not exists (select 1 from providers where id = p_provider and workspace_id = o.workspace_id) then return 'not_found'; end if;
  if p_service <> o.service_id then
    if not s.active or s.is_trial then return 'not_found'; end if;
    if cardinality(s.eligible_levels) > 0 and exists (select 1 from bookings x where x.id = any (p_bookings) and trim(x.level) <> '' and not (trim(x.level) = any (s.eligible_levels)))
      then return 'not_eligible'; end if;
  end if;
  if (p_service <> o.service_id or p_provider <> o.provider_id)
     and not exists (select 1 from provider_services where service_id = p_service and provider_id = p_provider) then return 'not_found'; end if;

  select timezone into tz from workspaces where id = o.workspace_id;
  d := (p_start at time zone tz)::date;
  ends := p_start + make_interval(mins => p_minutes);
  moves := p_start <> o.start_at or p_provider <> o.provider_id;
  places := coalesce(p_capacity, s.capacity);
  select count(*), max(x.capacity) into mates, mates_places from bookings x
   where x.service_id = p_service and x.provider_id = p_provider and x.start_at = p_start and x.status in ('confirmed','attended','no_show') and x.id <> all (p_bookings);
  if mates > 0 then                                                            -- joining another lesson: its number of places counts
    places := coalesce(mates_places, s.capacity);
    if places = 1 then return 'unavailable'; end if;                           -- somebody else's one-to-one lesson
  end if;
  if n + mates > places then return 'full'; end if;
  if moves and not exists (select 1 from public._bookable_times_all(p_service, d, d, p_provider, p_bookings, n, places, p_minutes) t where t.start_at = p_start)
    then return 'unavailable'; end if;
  if exists (select 1 from bookings x where x.provider_id = p_provider and x.status in ('confirmed','attended','no_show') and x.id <> all (p_bookings)
        and tstzrange(x.start_at, x.end_at) && tstzrange(p_start, ends) and not (x.service_id = p_service and x.start_at = p_start and places > 1))
    then return 'clash'; end if;

  actor := case when public.can_serve(o.workspace_id) then 'staff' else 'provider' end;
  begin
    update bookings set service_id = p_service, provider_id = p_provider, start_at = p_start, end_at = ends,
           capacity = nullif(places, s.capacity), exclusive = places = 1, changed_by = actor,
           reminded = case when p_start <> o.start_at then '{}' else reminded end
     where id = any (p_bookings);
  exception when exclusion_violation then return 'clash';
  end;
  if not moves then return 'changed'; end if;

  for b in select * from bookings where id = any (p_bookings) order by created_at, id loop
    if p_provider = o.provider_id then
      perform public._notify_booking('booking_rescheduled', b, actor, jsonb_build_object('old_start', o.start_at));
    else  -- another person: the office and the client hear about the change, one tutor loses the lesson and the other gets it
      pl := public._booking_payload(b) || jsonb_build_object('actor', actor, 'old_start', o.start_at,
              'old_provider', (select name from providers where id = o.provider_id));
      insert into notifications(workspace_id, audience, kind, provider_id, payload) values
        (b.workspace_id, 'admin', 'booking_rescheduled', b.provider_id, pl),
        (b.workspace_id, 'provider', 'booking_created', b.provider_id, pl),
        (b.workspace_id, 'provider', 'booking_cancelled', o.provider_id, pl || jsonb_build_object('start_at', o.start_at, 'end_at', o.end_at,
              'provider_id', o.provider_id, 'provider', pl->'old_provider', 'service', (select name from services where id = o.service_id)));
      if b.parent_contact_id is not null then
        insert into notifications(workspace_id, audience, kind, contact_id, payload) values (b.workspace_id, 'parent', 'booking_rescheduled', b.parent_contact_id, pl);
      end if;
    end if;
  end loop;
  return 'moved';
end $$;
revoke execute on function public.staff_change_lesson(uuid[], uuid, uuid, timestamptz, int, int) from public, anon;
grant execute on function public.staff_change_lesson(uuid[], uuid, uuid, timestamptz, int, int) to authenticated, service_role;

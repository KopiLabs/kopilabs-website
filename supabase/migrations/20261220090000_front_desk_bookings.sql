-- Front desk can book, move and cancel lessons. These four functions were written before the front_desk role existed
-- and let only owner and admin through (besides a tutor on their own lessons). The only change in each is is_staff to
-- can_serve (owner, admin, front desk). Bot and booking page calls have no signed-in user and behave as before.
CREATE OR REPLACE FUNCTION public.book_service(p_service uuid, p_provider uuid, p_start timestamp with time zone, p_student_name text, p_level text DEFAULT ''::text, p_mode text DEFAULT 'centre'::text, p_student_contact uuid DEFAULT NULL::uuid, p_parent_contact uuid DEFAULT NULL::uuid, p_bot_key text DEFAULT NULL::text, p_source text DEFAULT 'crm'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s services; tz text; d date; b uuid;
begin
  select * into s from services where id = p_service and active;
  if s.id is null then return null; end if;
  if auth.uid() is not null and not (public.can_serve(s.workspace_id) or public.is_own_provider(p_provider)) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if cardinality(s.eligible_levels) > 0 and coalesce(trim(p_level), '') <> '' and not (trim(p_level) = any (s.eligible_levels))
    then raise exception 'Not eligible for this level' using hint = 'not_eligible'; end if;

  if s.is_trial and p_student_contact is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_student_contact::text, 1));
    if exists (select 1 from bookings x where x.service_id = s.id and x.student_contact_id = p_student_contact and x.status <> 'cancelled')
      then raise exception 'Trial already used' using hint = 'trial_used'; end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_provider::text, 0));

  select timezone into tz from workspaces where id = s.workspace_id;
  d := (p_start at time zone tz)::date;
  if not exists (select 1 from public.bookable_times(p_service, d, d, p_provider) t where t.start_at = p_start)
    then return null; end if;

  begin
    insert into bookings(workspace_id, provider_id, service_id, start_at, end_at, student_name, level, mode,
                         student_contact_id, parent_contact_id, bot_key, source, exclusive)
    values (s.workspace_id, p_provider, p_service, p_start, p_start + make_interval(mins => s.duration_min),
            p_student_name, coalesce(p_level, ''), coalesce(p_mode, 'centre'),
            p_student_contact, p_parent_contact, p_bot_key, p_source, s.capacity = 1)
    returning id into b;
  exception when exclusion_violation then
    return null;
  end;
  return b;
end $function$
;

CREATE OR REPLACE FUNCTION public.cancel_service_booking(p_booking uuid, p_enforce_cutoff boolean DEFAULT true, p_actor text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare b bookings; cutoff int; actor text;
begin
  select * into b from bookings where id = p_booking and status = 'confirmed';
  if b.id is null then return 'not_found'; end if;
  if b.start_at is null then return 'legacy'; end if;
  if auth.uid() is not null and not (public.can_serve(b.workspace_id) or public.is_own_provider(b.provider_id))
    then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if auth.uid() is null and p_enforce_cutoff then
    select coalesce((settings->>'cancel_cutoff_hours')::int, 24) into cutoff from workspaces where id = b.workspace_id;
    if b.start_at - now() < make_interval(hours => cutoff) then return 'too_late'; end if;
  end if;
  actor := coalesce(p_actor, case
    when auth.uid() is not null then case when public.can_serve(b.workspace_id) then 'staff' else 'provider' end
    when p_enforce_cutoff then 'parent' else 'staff' end);
  update bookings set status = 'cancelled', changed_by = actor where id = b.id;
  return 'cancelled';
end $function$
;

CREATE OR REPLACE FUNCTION public.reschedule_booking(p_booking uuid, p_new_start timestamp with time zone, p_enforce_cutoff boolean DEFAULT true, p_actor text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare b bookings; b2 bookings; s services; tz text; d date; cutoff int; actor text;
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

  perform set_config('kopi.silent', '1', true);
  update bookings set status = 'cancelled' where id = b.id;
  if not exists (select 1 from public.bookable_times(b.service_id, d, d, b.provider_id) t where t.start_at = p_new_start) then
    update bookings set status = 'confirmed' where id = b.id;
    perform set_config('kopi.silent', '', true);
    return 'unavailable';
  end if;
  begin
    update bookings
       set status = 'confirmed', start_at = p_new_start,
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
end $function$
;

CREATE OR REPLACE FUNCTION public.staff_book(p_workspace uuid, p_service uuid, p_provider uuid, p_start timestamp with time zone, p_name text, p_phone text DEFAULT NULL::text, p_email text DEFAULT NULL::text, p_student_name text DEFAULT NULL::text)
 RETURNS TABLE(booking_id uuid, client_on_bot boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  select * into s from services where id = p_service and workspace_id = p_workspace and active;
  if s.id is null then return; end if;
  if not exists (select 1 from providers where id = p_provider and workspace_id = p_workspace and active) then return; end if;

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
  select (chat_id is not null) into on_bot from contacts where id = parent;
  return query select b, coalesce(on_bot, false);
end $function$
;


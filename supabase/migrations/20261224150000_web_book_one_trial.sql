-- GitHub issue 26, item 1: a child who took the free trial through the bot could take it again on the booking page, because web_book never matches a
-- parent who is on the bot (deliberately: a web booking must not attach to someone else's bot account, see web_booking.sql) and so made a fresh child
-- record that passed the one-trial-per-child check. web_book now refuses the free trial when a child with the same name under the same phone number
-- already holds or used it. The privacy rule is kept: the booking still goes on its own record. Everything else in web_book is unchanged.

CREATE OR REPLACE FUNCTION public.web_book(p_workspace uuid, p_service uuid, p_start timestamp with time zone, p_provider uuid, p_parent_name text, p_phone text, p_email text, p_student_name text, p_level text DEFAULT ''::text, p_mode text DEFAULT 'centre'::text, p_consent boolean DEFAULT false)
 RETURNS TABLE(booking_id uuid, provider_id uuid, provider_name text, claim_code text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare s services; tz text; d date; prov uuid; pk text := public.phone_key(p_phone);
        parent uuid; stu uuid; b uuid; code text;
        v_parent text := trim(coalesce(p_parent_name, ''));
        v_student text := coalesce(nullif(trim(coalesce(p_student_name, '')), ''), trim(coalesce(p_parent_name, '')));
        v_email text := nullif(trim(coalesce(p_email, '')), '');
begin
  if not coalesce(p_consent, false) then raise exception 'Consent is required' using hint = 'consent_required'; end if;
  if v_parent = '' or length(v_parent) > 80 then raise exception 'Parent name is required' using hint = 'name_required'; end if;
  if v_student = '' or length(v_student) > 80 then raise exception 'Student name is required' using hint = 'name_required'; end if;
  if length(pk) < 8 or length(pk) > 15 then raise exception 'A valid phone number is required'; end if;
  if v_email is not null and (length(v_email) > 120 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then raise exception 'Email looks wrong'; end if;

  -- Take turns per business: without this, many requests arriving at the same instant all count "4 so far" and all get in, so the caps
  -- would leak under load. Web bookings of one business queue for a few milliseconds each; other businesses are not held up.
  perform pg_advisory_xact_lock(hashtextextended('web_book:' || p_workspace::text, 11));

  -- Caps that hold however the request arrives (the website also limits each visitor): one phone number cannot hold or churn
  -- a business's calendar, and a business cannot be flooded with web bookings or made-up customers in an hour.
  if (select count(*) from bookings b join contacts c on c.id = b.parent_contact_id
       where b.workspace_id = p_workspace and b.source = 'web' and c.phone_key = pk and b.status = 'confirmed' and b.start_at > now()) >= 8
     or (select count(*) from bookings b join contacts c on c.id = b.parent_contact_id
          where b.workspace_id = p_workspace and b.source = 'web' and c.phone_key = pk and b.created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many bookings from this number. Please contact the business to book more.' using hint = 'phone_limit';
  end if;
  if (select count(*) from bookings b where b.workspace_id = p_workspace and b.source = 'web' and b.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Online booking is busy right now. Please try again later or contact the business.' using hint = 'busy';
  end if;

  select * into s from services where id = p_service and workspace_id = p_workspace and active;
  if s.id is null then return; end if;
  select w.timezone into tz from workspaces w where w.id = p_workspace;
  d := (p_start at time zone tz)::date;

  if p_provider is null then
    select t.provider_id into prov from public.bookable_times(p_service, d, d) t
     where t.start_at = p_start
     order by (select count(*) from bookings x where x.provider_id = t.provider_id and x.status = 'confirmed'
                 and x.start_at >= (d::timestamp at time zone tz) and x.start_at < ((d + 1)::timestamp at time zone tz)), t.provider_id
     limit 1;
    if prov is null then return; end if;
  else
    prov := p_provider;
    if not exists (select 1 from providers where id = prov and workspace_id = p_workspace and active) then return; end if;
  end if;

  -- One free trial per child, whichever way they booked it: a child with the same name under the same phone number who already holds or used this
  -- trial (through the bot, the booking page or the front desk) cannot take it again. Looked up by phone and name only; the booking itself still
  -- never attaches to a parent who is on the bot (privacy: anyone can type someone else's number).
  if s.is_trial and exists (
       select 1 from bookings x
         join contacts st on st.id = x.student_contact_id
         join contacts pr on pr.id = st.parent_id
        where x.workspace_id = p_workspace and x.service_id = s.id and x.status <> 'cancelled'
          and pr.phone_key = pk and lower(trim(st.name)) = lower(v_student)) then
    raise exception 'Trial already used' using hint = 'trial_used';
  end if;

  select c.id into parent from contacts c
   where c.workspace_id = p_workspace and c.kind = 'parent' and c.chat_id is null and c.phone_key = pk
   order by c.created_at limit 1;
  if parent is null and (select count(*) from contacts x where x.workspace_id = p_workspace and x.channel = 'web' and x.kind = 'parent' and x.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Online booking is busy right now. Please try again later or contact the business.' using hint = 'busy';
  end if;
  if parent is null then
    insert into contacts(workspace_id, kind, name, phone, email, channel, consent_at)
    values (p_workspace, 'parent', v_parent, trim(p_phone), coalesce(v_email, ''), 'web', now()) returning id into parent;
  else
    update contacts set consent_at = coalesce(consent_at, now()),
                        email = case when email = '' and v_email is not null then v_email else email end
     where id = parent;
  end if;

  select c.id into stu from contacts c
   where c.workspace_id = p_workspace and c.kind = 'student' and c.parent_id = parent and lower(c.name) = lower(v_student);
  if stu is null then
    insert into contacts(workspace_id, kind, name, parent_id, level) values (p_workspace, 'student', v_student, parent, coalesce(p_level, ''))
    returning id into stu;
  end if;

  b := public.book_service(p_service, prov, p_start, v_student, p_level, p_mode, stu, parent, null, 'web');
  if b is null then return; end if;

  delete from booking_claims where created_at < now() - interval '30 days';
  code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 20));
  insert into booking_claims(workspace_id, booking_id, code_hash, expires_at)
  values (p_workspace, b, encode(sha256(convert_to(code, 'UTF8')), 'hex'), least(now() + interval '24 hours', p_start));
  return query select b, prov, (select pr.name from providers pr where pr.id = prov), code;
end $function$;

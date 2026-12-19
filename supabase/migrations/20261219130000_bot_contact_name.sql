-- bot_set_contact_name / bot_contact_name: the parent confirms or types their own name in the bot, once
-- ("Is your name Lee? [Yes] [Change]"). The bot first saves the chat app's name (bot_get_or_create_contact),
-- which is often a nickname; staff alerts and the dashboard then show the name the parent gave.
-- Add-only: two new functions, service role only; no table, column or existing function changes.
-- Writes only contacts.name and custom.name_confirmed_at of that business's own parent contact, after consent
-- (as bot_set_student_level). Returns 'saved', or 'not_found' for another business, a student or an unknown id.
create function public.bot_set_contact_name(p_workspace uuid, p_contact uuid, p_name text)
returns text language plpgsql security definer set search_path = public as $$
declare v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')); agreed timestamptz;
begin
  if v_name = '' or length(v_name) > 80 then raise exception 'Name is required' using hint = 'name_required'; end if;
  select c.consent_at into agreed from contacts c where c.id = p_contact and c.workspace_id = p_workspace and c.kind = 'parent';
  if not found then return 'not_found'; end if;
  if agreed is null then raise exception 'Consent is required' using hint = 'consent_required'; end if;
  update contacts
     set name = v_name, custom = coalesce(custom, '{}'::jsonb) || jsonb_build_object('name_confirmed_at', now())
   where id = p_contact and workspace_id = p_workspace and kind = 'parent';
  return 'saved';
end $$;

-- The parent's saved name and when they confirmed it (null = never asked: the bot asks once). Read only.
create function public.bot_contact_name(p_workspace uuid, p_contact uuid)
returns table(name text, confirmed_at timestamptz) language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  return query
    select c.name, case when c.custom->>'name_confirmed_at' ~ '^\d{4}-' then (c.custom->>'name_confirmed_at')::timestamptz end
      from contacts c where c.id = p_contact and c.workspace_id = p_workspace and c.kind = 'parent';
end $$;

revoke execute on function public.bot_set_contact_name(uuid, uuid, text), public.bot_contact_name(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.bot_set_contact_name(uuid, uuid, text), public.bot_contact_name(uuid, uuid)
  to service_role;

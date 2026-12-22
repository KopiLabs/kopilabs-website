-- bot_set_contact_source: which link a chat customer came by, saved by the bot after they agree.
-- Each business's link page, the QR code on its door, its Instagram and Google open its bot with t.me/<bot>?start=<source>
-- (web, qr, ig, google or a short code). The bot holds the source until the customer presses "I agree", then calls this.
-- Add-only: one new function, service role only; no table, column, policy or existing function changes.
-- Writes only custom.source_link of that business's own parent contact, after consent (as bot_set_contact_name writes
-- custom.name_confirmed_at). The first source is kept: a later link never overwrites it.
-- Returns 'saved', 'kept' (a source was already there) or 'not_found' (another business, a student or an unknown id).
create function public.bot_set_contact_source(p_workspace uuid, p_contact uuid, p_source text)
returns text language plpgsql security definer set search_path = public as $$
declare v_source text := lower(btrim(coalesce(p_source, ''))); agreed timestamptz;
begin
  if v_source !~ '^[a-z0-9][a-z0-9_-]{0,23}$' then raise exception 'Source looks wrong' using hint = 'bad_source'; end if;
  select c.consent_at into agreed from contacts c where c.id = p_contact and c.workspace_id = p_workspace and c.kind = 'parent';
  if not found then return 'not_found'; end if;
  if agreed is null then raise exception 'Consent is required' using hint = 'consent_required'; end if;
  update contacts
     set custom = coalesce(custom, '{}'::jsonb) || jsonb_build_object('source_link', v_source)
   where id = p_contact and workspace_id = p_workspace and kind = 'parent'
     and coalesce(custom->>'source_link', '') = '';
  return case when found then 'saved' else 'kept' end;
end $$;

revoke execute on function public.bot_set_contact_source(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.bot_set_contact_source(uuid, uuid, text) to service_role;

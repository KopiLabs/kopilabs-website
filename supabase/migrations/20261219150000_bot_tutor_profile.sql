-- Tutor details in the bot (no photos yet): at "Pick a tutor" the bot lists each tutor's subjects, offers only
-- tutors who teach the child's level, and shows one line about the tutor ("NIE-trained, 8 years of PSLE Maths").
-- providers already has subjects and levels; this adds:
--   bot_line    one line about the tutor, 100 characters at most, default ''
--   show_in_bot the business chose to show that line in the bot (default false: opt-in, the tutor agrees first)
-- bot_list_providers and bot_list_all_providers return subjects, levels and bot_line as their last columns
-- (bot_line is '' unless show_in_bot). Same names and arguments; no earlier column changes.
-- Not add-only (so for Rif to merge): alter table providers adds two columns (with defaults), and both functions
-- are dropped and re-created with three more columns at the end. The booking page's API returns them too.
-- Photos (a private bucket, consent time) come later, after the DPA.
alter table public.providers add column bot_line text not null default '' check (length(bot_line) <= 100),
                             add column show_in_bot boolean not null default false;

drop function public.bot_list_providers(uuid, uuid);
create function public.bot_list_providers(p_workspace uuid, p_service uuid)
returns table(id uuid, name text, subjects text[], levels text[], bot_line text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  return query select p.id, p.name, p.subjects, p.levels, case when p.show_in_bot then btrim(p.bot_line) else '' end
               from providers p
               join provider_services ps on ps.provider_id = p.id
               join services s on s.id = ps.service_id
               where s.id = p_service and s.workspace_id = p_workspace and p.workspace_id = p_workspace and p.active
               order by p.name;
end $$;

drop function public.bot_list_all_providers(uuid);
create function public.bot_list_all_providers(p_workspace uuid)
returns table(id uuid, name text, subjects text[], levels text[], bot_line text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  return query select p.id, p.name, p.subjects, p.levels, case when p.show_in_bot then btrim(p.bot_line) else '' end
               from providers p where p.workspace_id = p_workspace and p.active order by p.name;
end $$;

revoke execute on function public.bot_list_providers(uuid, uuid), public.bot_list_all_providers(uuid)
  from public, anon, authenticated;
grant execute on function public.bot_list_providers(uuid, uuid), public.bot_list_all_providers(uuid)
  to service_role;

-- services.description: one short line about a service (what happens, who it suits), shown under it in the bot
-- ("📝 ...") and returned to the booking page. 150 characters at most; empty = none.
-- Not add-only (so for Rif to merge): alter table services adds one column (default '', so the dashboard's
-- existing inserts and selects are unchanged), and bot_list_services is dropped and re-created with it as its
-- last column (same name, same argument, earlier columns unchanged). The booking page's API returns it too.
alter table public.services add column description text not null default ''
  check (length(description) <= 150);

drop function public.bot_list_services(uuid);
create function public.bot_list_services(p_workspace uuid)
returns table(id uuid, name text, duration_min int, price_cents int, mode text, capacity int,
              is_trial boolean, eligible_field text, eligible_values text[], description text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  return query select s.id, s.name, s.duration_min, s.price_cents, s.mode, s.capacity, s.is_trial,
                      case when cardinality(s.eligible_levels) > 0 then 'level' end, s.eligible_levels,
                      btrim(s.description)
               from services s where s.workspace_id = p_workspace and s.active order by s.name;
end $$;

revoke execute on function public.bot_list_services(uuid) from public, anon, authenticated;
grant execute on function public.bot_list_services(uuid) to service_role;

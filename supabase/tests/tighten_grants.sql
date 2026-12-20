-- tighten_grants: visitors have no table rights, signed-in users only what the dashboard uses, and a new table starts
-- with none. Rolls back; "PASS" = all held.
begin;
create table public.zz_grant_probe(id int);

do $$
declare bad text;
begin
  select string_agg(c.relname || ':' || a.privilege_type, ', ') into bad
    from pg_class c cross join lateral aclexplode(c.relacl) a
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'S')
     and (a.grantee = 'anon'::regrole
          or (a.grantee = 'authenticated'::regrole and a.privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN')));
  if bad is not null then raise exception 'FAIL: extra rights %', bad; end if;

  if has_table_privilege('authenticated', 'public.messages', 'update') or has_table_privilege('authenticated', 'public.messages', 'delete') then
    raise exception 'FAIL: staff can still change messages'; end if;
  if has_table_privilege('authenticated', 'public.members', 'insert') or has_table_privilege('authenticated', 'public.members', 'update')
     or has_table_privilege('authenticated', 'public.workspaces', 'insert') or has_table_privilege('authenticated', 'public.workspaces', 'delete')
     or has_table_privilege('authenticated', 'public.bot_kv', 'select') then
    raise exception 'FAIL: members, workspaces or bot_kv too open'; end if;
  if has_table_privilege('authenticated', 'public.zz_grant_probe', 'select') or has_table_privilege('anon', 'public.zz_grant_probe', 'select') then
    raise exception 'FAIL: a new table is open by default'; end if;

  -- what the dashboard still needs
  if not (has_table_privilege('authenticated', 'public.messages', 'select') and has_table_privilege('authenticated', 'public.messages', 'insert')
      and has_table_privilege('authenticated', 'public.members', 'select') and has_table_privilege('authenticated', 'public.members', 'delete')
      and has_column_privilege('authenticated', 'public.workspaces', 'settings', 'update')
      and has_table_privilege('authenticated', 'public.follow_ups', 'update')
      and has_table_privilege('authenticated', 'public.contacts', 'delete')
      and has_table_privilege('service_role', 'public.messages', 'update')) then
    raise exception 'FAIL: a needed right is missing'; end if;
end $$;

select 'PASS' as result;
rollback;

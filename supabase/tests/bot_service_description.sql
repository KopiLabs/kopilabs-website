-- bot_service_description: services.description defaults to '' and holds 150 characters at most; bot_list_services
-- returns it (trimmed) with every earlier column unchanged, only that business's active services; an owner can set
-- it through the table (RLS), a tutor and another business can't; browser roles still can't call bot_list_services.
-- Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000a2', 'tutor-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner-b@test.invalid');
insert into public.workspaces(id, name) values
  ('10000000-0000-0000-0000-00000000000a', 'A'),
  ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.members(workspace_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'provider'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.services(id, workspace_id, name, duration_min, price_cents, capacity, mode, is_trial, eligible_levels, active) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'Maths trial', 60, 3000, 6, 'in_person', true, '{P5,P6}', true),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'Old class', 60, 0, 1, 'online', false, '{}', false),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'B class', 45, 0, 1, 'online', false, '{}', true);

do $$ begin
  if (select description from public.services where id = '20000000-0000-0000-0000-0000000000a1') <> ''
    then raise exception 'FAIL: default is not empty'; end if;
  begin update public.services set description = repeat('x', 151) where id = '20000000-0000-0000-0000-0000000000a1';
        raise exception 'FAIL: 151 characters saved';
  exception when check_violation then null; end;
  update public.services set description = repeat('x', 150) where id = '20000000-0000-0000-0000-0000000000a1';
end $$;

-- An owner sets it on their own service; a tutor and the other business's owner can't.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
update public.services set description = '  Small group, 90 min, worksheets included.  ' where id = '20000000-0000-0000-0000-0000000000a1';
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
update public.services set description = 'tutor' where id = '20000000-0000-0000-0000-0000000000a1';
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1"}';
update public.services set description = 'other business' where id = '20000000-0000-0000-0000-0000000000a1';
do $$ begin
  begin perform public.bot_list_services('10000000-0000-0000-0000-00000000000a');
        raise exception 'FAIL: signed-in user called bot_list_services';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform public.bot_list_services('10000000-0000-0000-0000-00000000000a');
        raise exception 'FAIL: anon called bot_list_services';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role service_role;
select set_config('request.jwt.claims', '', true);
do $$
declare r record; n int;
begin
  if (select description from public.services where id = '20000000-0000-0000-0000-0000000000a1')
     <> '  Small group, 90 min, worksheets included.  ' then raise exception 'FAIL: owner''s description not kept (or someone else changed it)'; end if;
  select count(*) into n from public.bot_list_services('10000000-0000-0000-0000-00000000000a');
  if n <> 1 then raise exception 'FAIL: % services listed (only the active one of A)', n; end if;
  select * into r from public.bot_list_services('10000000-0000-0000-0000-00000000000a');
  if r.description <> 'Small group, 90 min, worksheets included.' then raise exception 'FAIL: description is %', r.description; end if;
  -- every earlier column as before
  if r.id <> '20000000-0000-0000-0000-0000000000a1' or r.name <> 'Maths trial' or r.duration_min <> 60 or r.price_cents <> 3000
     or r.mode <> 'in_person' or r.capacity <> 6 or not r.is_trial or r.eligible_field <> 'level' or r.eligible_values <> '{P5,P6}'
    then raise exception 'FAIL: an earlier column changed'; end if;
  select * into r from public.bot_list_services('10000000-0000-0000-0000-00000000000b');
  if r.description <> '' or r.eligible_field is not null then raise exception 'FAIL: B''s service'; end if;
end $$;
reset role;

select 'PASS' as result;
rollback;

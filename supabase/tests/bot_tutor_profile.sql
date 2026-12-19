-- bot_tutor_profile: providers.bot_line (100 characters at most, default '') and show_in_bot (default false);
-- bot_list_providers and bot_list_all_providers return subjects, levels and bot_line (trimmed, '' unless
-- show_in_bot), only that business's active tutors, earlier columns unchanged; an owner sets them through the table,
-- a tutor and another business can't; browser roles still can't call either function.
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
insert into public.services(id, workspace_id, name, duration_min) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'Maths', 60),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'B class', 60);
insert into public.providers(id, workspace_id, name, subjects, levels, active) values
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'Ms Koh', '{Maths}', '{Sec 1,Sec 2}', true),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'Mr Tan', '{}', '{}', true),
  ('50000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-00000000000a', 'Mr Gone', '{Maths}', '{}', false),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'Ms B', '{English}', '{P1}', true);
insert into public.provider_services(provider_id, service_id) values
  ('50000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a1'),
  ('50000000-0000-0000-0000-0000000000a2', '20000000-0000-0000-0000-0000000000a1'),
  ('50000000-0000-0000-0000-0000000000a3', '20000000-0000-0000-0000-0000000000a1'),
  ('50000000-0000-0000-0000-0000000000b1', '20000000-0000-0000-0000-0000000000b1');

do $$ begin
  if (select bot_line from public.providers where id = '50000000-0000-0000-0000-0000000000a1') <> ''
     or (select show_in_bot from public.providers where id = '50000000-0000-0000-0000-0000000000a1')
    then raise exception 'FAIL: defaults'; end if;
  begin update public.providers set bot_line = repeat('x', 101) where id = '50000000-0000-0000-0000-0000000000a1';
        raise exception 'FAIL: 101 characters saved';
  exception when check_violation then null; end;
end $$;

-- An owner sets both on their own tutors; a tutor and the other business's owner can't.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
update public.providers set bot_line = '  NIE-trained, 8 years of O-level Maths ', show_in_bot = true
 where id = '50000000-0000-0000-0000-0000000000a1';
update public.providers set bot_line = 'Not shown yet' where id = '50000000-0000-0000-0000-0000000000a2';
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
update public.providers set bot_line = 'tutor', show_in_bot = false where id = '50000000-0000-0000-0000-0000000000a1';
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1"}';
update public.providers set bot_line = 'other business' where id = '50000000-0000-0000-0000-0000000000a1';
do $$ begin
  begin perform public.bot_list_providers('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1');
        raise exception 'FAIL: signed-in user called bot_list_providers';
  exception when insufficient_privilege then null; end;
  begin perform public.bot_list_all_providers('10000000-0000-0000-0000-00000000000a');
        raise exception 'FAIL: signed-in user called bot_list_all_providers';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform public.bot_list_providers('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1');
        raise exception 'FAIL: anon called bot_list_providers';
  exception when insufficient_privilege then null; end;
  begin perform public.bot_list_all_providers('10000000-0000-0000-0000-00000000000a');
        raise exception 'FAIL: anon called bot_list_all_providers';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role service_role;
select set_config('request.jwt.claims', '', true);
do $$
declare wa uuid := '10000000-0000-0000-0000-00000000000a'; wb uuid := '10000000-0000-0000-0000-00000000000b';
        maths uuid := '20000000-0000-0000-0000-0000000000a1';
        got text;
begin
  if (select bot_line from public.providers where id = '50000000-0000-0000-0000-0000000000a1')
     <> '  NIE-trained, 8 years of O-level Maths ' then raise exception 'FAIL: owner''s line not kept (or someone else changed it)'; end if;
  -- by service: active tutors of that service, by name, with their details; a hidden line stays hidden
  select string_agg(format('%s|%s|%s|%s', name, subjects, levels, bot_line), ' ; ' order by name) into got
    from public.bot_list_providers(wa, maths);
  if got <> 'Mr Tan|{}|{}| ; Ms Koh|{Maths}|{"Sec 1","Sec 2"}|NIE-trained, 8 years of O-level Maths'
    then raise exception 'FAIL: bot_list_providers gave %', got; end if;
  -- all tutors: the same details
  select string_agg(format('%s|%s|%s', name, subjects, bot_line), ' ; ' order by name) into got
    from public.bot_list_all_providers(wa);
  if got <> 'Mr Tan|{}| ; Ms Koh|{Maths}|NIE-trained, 8 years of O-level Maths'
    then raise exception 'FAIL: bot_list_all_providers gave %', got; end if;
  -- another business's service through A, and B's own list: nothing of A's
  if exists (select 1 from public.bot_list_providers(wa, '20000000-0000-0000-0000-0000000000b1')) then raise exception 'FAIL: B''s service via A'; end if;
  if exists (select 1 from public.bot_list_providers(wb, maths)) then raise exception 'FAIL: A''s service via B'; end if;
  select string_agg(name, ',') into got from public.bot_list_all_providers(wb);
  if got <> 'Ms B' then raise exception 'FAIL: B lists %', got; end if;
end $$;
reset role;

select 'PASS' as result;
rollback;

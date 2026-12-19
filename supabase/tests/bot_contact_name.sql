-- bot_set_contact_name / bot_contact_name: a parent's own name saved (spaces tidied, confirmed time written, other
-- custom kept) in that business only; refuses an empty or long name and a parent who hasn't agreed; a student,
-- another business or an unknown id is not_found and unchanged; the change is in audit_log; browser roles can't call
-- either. Rolls back; "PASS" = all held.
begin;
insert into public.workspaces(id, name) values
  ('10000000-0000-0000-0000-00000000000a', 'A'),
  ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.contacts(id, workspace_id, kind, name, consent_at, custom) values
  ('30000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'parent', 'Lee', now(), '{"note": "kept"}'),
  ('30000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-00000000000a', 'parent', 'Parent', null, '{}'),
  ('30000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'parent', 'Mrs Lee (B)', now(), '{}');
insert into public.contacts(id, workspace_id, kind, name, parent_id) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'student', 'Ben', '30000000-0000-0000-0000-0000000000a1');

set local role service_role;
select set_config('request.jwt.claims', '', true);
do $$
declare wa uuid := '10000000-0000-0000-0000-00000000000a'; wb uuid := '10000000-0000-0000-0000-00000000000b';
        lee uuid := '30000000-0000-0000-0000-0000000000a1'; nobody uuid := '30000000-0000-0000-0000-0000000000a3';
        leeb uuid := '30000000-0000-0000-0000-0000000000b1'; ben uuid := '40000000-0000-0000-0000-0000000000a1';
        r record;
begin
  -- Never confirmed yet: the name, no time.
  select * into r from public.bot_contact_name(wa, lee);
  if r.name <> 'Lee' or r.confirmed_at is not null then raise exception 'FAIL: before: % %', r.name, r.confirmed_at; end if;
  -- Saved: spaces tidied, the time written, other custom kept.
  if public.bot_set_contact_name(wa, lee, '  Lee   Mei  Ling ') <> 'saved' then raise exception 'FAIL: not saved'; end if;
  select * into r from public.bot_contact_name(wa, lee);
  if r.name <> 'Lee Mei Ling' then raise exception 'FAIL: name is %', r.name; end if;
  if r.confirmed_at is distinct from now() then raise exception 'FAIL: confirmed_at not written'; end if;
  if (select custom->>'note' from public.contacts where id = lee) is distinct from 'kept' then raise exception 'FAIL: custom overwritten'; end if;
  -- "Yes" (the same name again): saved.
  if public.bot_set_contact_name(wa, lee, 'Lee Mei Ling') <> 'saved' then raise exception 'FAIL: confirm not saved'; end if;
  -- Another business, a student, an unknown id: not_found, nothing changes, nothing read.
  if public.bot_set_contact_name(wb, lee, 'X') <> 'not_found' then raise exception 'FAIL: A''s parent via B'; end if;
  if public.bot_set_contact_name(wa, leeb, 'X') <> 'not_found' then raise exception 'FAIL: B''s parent in A'; end if;
  if (select name from public.contacts where id = leeb) <> 'Mrs Lee (B)' then raise exception 'FAIL: B''s parent changed'; end if;
  if public.bot_set_contact_name(wa, ben, 'X') <> 'not_found' then raise exception 'FAIL: a student renamed'; end if;
  if (select name from public.contacts where id = ben) <> 'Ben' then raise exception 'FAIL: student changed'; end if;
  if public.bot_set_contact_name(wa, gen_random_uuid(), 'X') <> 'not_found' then raise exception 'FAIL: unknown id'; end if;
  if exists (select 1 from public.bot_contact_name(wb, lee)) then raise exception 'FAIL: A''s parent read via B'; end if;
  if exists (select 1 from public.bot_contact_name(wa, ben)) then raise exception 'FAIL: a student read'; end if;
  -- Refused: empty, only spaces, over 80 characters, no consent.
  begin perform public.bot_set_contact_name(wa, lee, '   '); raise exception 'FAIL: empty name saved';
  exception when raise_exception then if sqlerrm <> 'Name is required' then raise; end if; end;
  begin perform public.bot_set_contact_name(wa, lee, null); raise exception 'FAIL: null name saved';
  exception when raise_exception then if sqlerrm <> 'Name is required' then raise; end if; end;
  begin perform public.bot_set_contact_name(wa, lee, repeat('x', 81)); raise exception 'FAIL: long name saved';
  exception when raise_exception then if sqlerrm <> 'Name is required' then raise; end if; end;
  begin perform public.bot_set_contact_name(wa, nobody, 'Tan'); raise exception 'FAIL: no consent saved';
  exception when raise_exception then if sqlerrm <> 'Consent is required' then raise; end if; end;
  if (select name from public.contacts where id = nobody) <> 'Parent' then raise exception 'FAIL: no-consent parent changed'; end if;
  if (select name from public.contacts where id = lee) <> 'Lee Mei Ling' then raise exception 'FAIL: refused call changed the name'; end if;
end $$;
reset role;

-- The change is in the audit trail (field names only, our server as the actor), and the codes are set.
do $$ begin
  if not exists (select 1 from public.audit_log where table_name = 'contacts' and row_id = '30000000-0000-0000-0000-0000000000a1'
                   and action = 'update' and 'name' = any (changed) and actor is null)
    then raise exception 'FAIL: name change not audited'; end if;
  begin perform public.bot_set_contact_name('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1', '');
  exception when raise_exception then
    declare h text; begin get stacked diagnostics h = pg_exception_hint;
      if h is distinct from 'name_required' then raise exception 'FAIL: hint is %', h; end if; end;
  end;
end $$;

-- Browser roles cannot call either.
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner@test.invalid');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$ begin
  begin perform public.bot_set_contact_name('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1', 'X');
        raise exception 'FAIL: signed-in user called bot_set_contact_name';
  exception when insufficient_privilege then null; end;
  begin perform public.bot_contact_name('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1');
        raise exception 'FAIL: signed-in user called bot_contact_name';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform public.bot_set_contact_name('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1', 'X');
        raise exception 'FAIL: anon called bot_set_contact_name';
  exception when insufficient_privilege then null; end;
  begin perform public.bot_contact_name('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1');
        raise exception 'FAIL: anon called bot_contact_name';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select 'PASS' as result;
rollback;

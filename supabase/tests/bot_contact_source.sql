-- bot_set_contact_source: the link a customer came by, saved once (lower case, other custom kept) in that business
-- only; a second call keeps the first; refuses a bad source and a parent who hasn't agreed; a student, another
-- business or an unknown id is not_found and unchanged; the change is in audit_log; browser roles can't call it.
-- Rolls back; "PASS" = all held.
begin;
insert into public.workspaces(id, name) values
  ('10000000-0000-0000-0000-00000000000a', 'A'),
  ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.contacts(id, workspace_id, kind, name, consent_at, custom) values
  ('30000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'parent', 'Lee', now(), '{"note": "kept"}'),
  ('30000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'parent', 'Tan', now(), '{}'),
  ('30000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-00000000000a', 'parent', 'Parent', null, '{}'),
  ('30000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'parent', 'Mrs Lee (B)', now(), '{}');
insert into public.contacts(id, workspace_id, kind, name, parent_id) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'student', 'Ben', '30000000-0000-0000-0000-0000000000a1');

set local role service_role;
select set_config('request.jwt.claims', '', true);
do $$
declare wa uuid := '10000000-0000-0000-0000-00000000000a'; wb uuid := '10000000-0000-0000-0000-00000000000b';
        lee uuid := '30000000-0000-0000-0000-0000000000a1'; tan uuid := '30000000-0000-0000-0000-0000000000a2';
        nobody uuid := '30000000-0000-0000-0000-0000000000a3'; leeb uuid := '30000000-0000-0000-0000-0000000000b1';
        ben uuid := '40000000-0000-0000-0000-0000000000a1';
begin
  -- Saved, lower case and trimmed; other custom kept.
  if public.bot_set_contact_source(wa, lee, ' QR ') <> 'saved' then raise exception 'FAIL: not saved'; end if;
  if (select custom->>'source_link' from public.contacts where id = lee) is distinct from 'qr' then raise exception 'FAIL: source is wrong'; end if;
  if (select custom->>'note' from public.contacts where id = lee) is distinct from 'kept' then raise exception 'FAIL: custom overwritten'; end if;
  -- The first link wins: a second call keeps it.
  if public.bot_set_contact_source(wa, lee, 'web') <> 'kept' then raise exception 'FAIL: second call not kept'; end if;
  if (select custom->>'source_link' from public.contacts where id = lee) <> 'qr' then raise exception 'FAIL: first source overwritten'; end if;
  -- Empty custom: saved; a short code is a source.
  if public.bot_set_contact_source(wa, tan, 'open_day-2027') <> 'saved' then raise exception 'FAIL: empty custom not saved'; end if;
  if (select custom->>'source_link' from public.contacts where id = tan) <> 'open_day-2027' then raise exception 'FAIL: code wrong'; end if;
  -- Another business, a student, an unknown id: not_found, nothing changes.
  if public.bot_set_contact_source(wb, lee, 'ig') <> 'not_found' then raise exception 'FAIL: A''s parent via B'; end if;
  if public.bot_set_contact_source(wa, leeb, 'ig') <> 'not_found' then raise exception 'FAIL: B''s parent in A'; end if;
  if (select custom from public.contacts where id = leeb) <> '{}'::jsonb then raise exception 'FAIL: B''s parent changed'; end if;
  if public.bot_set_contact_source(wa, ben, 'ig') <> 'not_found' then raise exception 'FAIL: a student written'; end if;
  if (select custom ? 'source_link' from public.contacts where id = ben) then raise exception 'FAIL: student changed'; end if;
  if public.bot_set_contact_source(wa, gen_random_uuid(), 'ig') <> 'not_found' then raise exception 'FAIL: unknown id'; end if;
  -- Refused: empty, null, bad characters, too long, no consent.
  begin perform public.bot_set_contact_source(wa, nobody, 'qr'); raise exception 'FAIL: no consent saved';
  exception when raise_exception then if sqlerrm <> 'Consent is required' then raise; end if; end;
  if (select custom from public.contacts where id = nobody) <> '{}'::jsonb then raise exception 'FAIL: no-consent parent changed'; end if;
  begin perform public.bot_set_contact_source(wa, tan, ''); raise exception 'FAIL: empty saved';
  exception when raise_exception then if sqlerrm <> 'Source looks wrong' then raise; end if; end;
  begin perform public.bot_set_contact_source(wa, tan, null); raise exception 'FAIL: null saved';
  exception when raise_exception then if sqlerrm <> 'Source looks wrong' then raise; end if; end;
  begin perform public.bot_set_contact_source(wa, tan, 'a b'); raise exception 'FAIL: space saved';
  exception when raise_exception then if sqlerrm <> 'Source looks wrong' then raise; end if; end;
  begin perform public.bot_set_contact_source(wa, tan, '<script>'); raise exception 'FAIL: tag saved';
  exception when raise_exception then if sqlerrm <> 'Source looks wrong' then raise; end if; end;
  begin perform public.bot_set_contact_source(wa, tan, repeat('x', 25)); raise exception 'FAIL: long saved';
  exception when raise_exception then if sqlerrm <> 'Source looks wrong' then raise; end if; end;
end $$;
reset role;

-- The change is in the audit trail (field names only, our server as the actor), and the codes are set.
do $$ begin
  if not exists (select 1 from public.audit_log where table_name = 'contacts' and row_id = '30000000-0000-0000-0000-0000000000a1'
                   and action = 'update' and 'custom' = any (changed) and actor is null)
    then raise exception 'FAIL: source not audited'; end if;
  begin perform public.bot_set_contact_source('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1', '');
  exception when raise_exception then
    declare h text; begin get stacked diagnostics h = pg_exception_hint;
      if h is distinct from 'bad_source' then raise exception 'FAIL: hint is %', h; end if; end;
  end;
  begin perform public.bot_set_contact_source('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a3', 'qr');
  exception when raise_exception then
    declare h text; begin get stacked diagnostics h = pg_exception_hint;
      if h is distinct from 'consent_required' then raise exception 'FAIL: consent hint is %', h; end if; end;
  end;
end $$;

-- Browser roles cannot call it.
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner@test.invalid');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$ begin
  begin perform public.bot_set_contact_source('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a2', 'qr');
        raise exception 'FAIL: signed-in user called bot_set_contact_source';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform public.bot_set_contact_source('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a2', 'qr');
        raise exception 'FAIL: anon called bot_set_contact_source';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select 'PASS' as result;
rollback;

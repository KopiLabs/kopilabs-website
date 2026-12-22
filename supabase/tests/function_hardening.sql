-- Security clean-up: the twelve internal helpers have a fixed search_path; trigger helpers cannot be called through the API by anonymous
-- or signed-in users but the triggers still work for signed-in staff (phone key, money guards); phone_key and team_invite_preview are
-- still callable by whoever needs them. Rolls back; "PASS" = all held.
begin;
do $$
declare r record; n int := 0;
begin
  for r in select p.proname, p.proconfig from pg_proc p where p.pronamespace = 'public'::regnamespace
            and p.proname in ('phone_key', 'contacts_set_phone_key', '_invite_hash', '_invoice_payments_guard', '_invoice_payments_keep', '_invoice_keep',
                              '_invoice_paid_matches', '_invoice_plan_locked', '_invoice_plan_matches', '_invoice_refunds_guard', '_invoice_refunds_keep', '_invoice_refunded_matches') loop
    n := n + 1;
    if r.proconfig is null or not exists (select 1 from unnest(r.proconfig) c where c like 'search_path=%') then raise exception 'FAIL: % has no fixed search_path', r.proname; end if;
  end loop;
  if n <> 12 then raise exception 'FAIL: expected 12 helper functions, found %', n; end if;
  -- no trigger function in the public schema is open to the API roles
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prorettype = 'trigger'::regtype
              and p.proname in ('contacts_guard_links', 'contacts_set_phone_key', '_invoice_payments_guard', '_invoice_payments_keep', '_invoice_keep',
                                '_invoice_paid_matches', '_invoice_plan_locked', '_invoice_plan_matches', '_invoice_refunds_guard', '_invoice_refunds_keep', '_invoice_refunded_matches')
              and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))) then
    raise exception 'FAIL: a trigger helper is still callable through the API';
  end if;
  if not has_function_privilege('authenticated', 'public.phone_key(text)', 'execute') then raise exception 'FAIL: phone_key must stay callable'; end if;
  if not has_function_privilege('anon', 'public.team_invite_preview(text)', 'execute') then raise exception 'FAIL: the join page needs team_invite_preview'; end if;
end $$;

-- the triggers still do their work for a signed-in owner
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid');
insert into public.workspaces(id, name) values ('10000000-0000-0000-0000-00000000000a', 'A');
insert into public.members(workspace_id, user_id, role) values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; c uuid := gen_random_uuid(); inv uuid;
begin
  insert into public.contacts(id, workspace_id, kind, name, phone) values (c, w, 'parent', 'Mdm Tan', '+65 9123 4567');
  if (select phone_key from public.contacts where id = c) <> '91234567' then raise exception 'FAIL: phone key trigger stopped working'; end if;
  inv := public.create_invoice(w, c, '[{"description":"x","quantity":1,"unit_price_cents":10000}]');
  perform public.record_payment(inv, 4000, 'cash');
  if (select paid_cents from public.invoices where id = inv) <> 4000 then raise exception 'FAIL: payment guards stopped working'; end if;
  begin delete from public.invoices where id = inv; raise exception 'FAIL: an invoice can be deleted';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
-- and nobody can call a trigger helper by hand
do $$ begin
  begin perform public.contacts_guard_links(); raise exception 'FAIL: signed-in user called a trigger helper';
  exception when insufficient_privilege then null; end;
end $$;
select 'PASS';
rollback;

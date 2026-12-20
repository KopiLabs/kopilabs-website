-- packages: owner/admin set up prepaid packages and put them on an invoice; paying gives the customer the lessons as credits (lessons x quantity);
-- undoing the payment takes them back unless some are used; the team (front desk too) ticks lessons off and back, never below 0 or above the total;
-- front desk and other businesses cannot see packages or invoices; a package from another business is refused. Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000a2', 'front-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner-b@test.invalid');
insert into public.workspaces(id, name) values ('10000000-0000-0000-0000-00000000000a', 'A'), ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.members(workspace_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'front_desk'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.contacts(id, workspace_id, kind, name) values
  ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mdm Tan'),
  ('30000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 'parent', 'Mr Lim');
insert into public.packages(id, workspace_id, name, sessions, price_cents) values
  ('40000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 'B pack', 5, 10000);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; c uuid := '30000000-0000-0000-0000-00000000000a'; pk uuid; inv uuid; cp uuid;
begin
  insert into public.packages(workspace_id, name, sessions, price_cents) values (w, '10 Maths lessons', 10, 60000) returning id into pk;
  begin insert into public.packages(workspace_id, name, sessions, price_cents) values (w, '10 MATHS lessons', 10, 1); raise exception 'FAIL: same name twice';
  exception when unique_violation then null; end;
  begin insert into public.packages(workspace_id, name, sessions, price_cents) values (w, 'Zero', 0, 1); raise exception 'FAIL: zero lessons';
  exception when check_violation then null; end;
  begin insert into public.packages(workspace_id, name, sessions, price_cents) values ('10000000-0000-0000-0000-00000000000b', 'Sneaky', 1, 1); raise exception 'FAIL: another business';
  exception when insufficient_privilege or others then if sqlerrm like 'FAIL%' then raise; end if; end;

  begin perform public.create_invoice(w, c, format('[{"description":"x","quantity":1,"unit_price_cents":100,"package_id":"%s"}]', '40000000-0000-0000-0000-00000000000b')::jsonb);
    raise exception 'FAIL: another business''s package'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;

  inv := public.create_invoice(w, c, format('[{"description":"10 Maths lessons","quantity":2,"unit_price_cents":60000,"package_id":"%s"},{"description":"Workbook","quantity":1,"unit_price_cents":2000}]', pk)::jsonb);
  if (select sessions from public.invoice_items where invoice_id = inv and package_id = pk) <> 10 then raise exception 'FAIL: lessons not copied onto the line'; end if;
  if (select count(*) from public.customer_packages) <> 0 then raise exception 'FAIL: credits before payment'; end if;

  perform public.set_invoice_status(inv, 'paid', 'cash');
  select id into cp from public.customer_packages where invoice_id = inv;
  if (select sessions_total || '/' || sessions_used from public.customer_packages where id = cp) <> '20/0' then raise exception 'FAIL: 2 x 10 lessons expected'; end if;
  if (select count(*) from public.customer_packages) <> 1 then raise exception 'FAIL: only the package line gives credits'; end if;

  perform public.use_package_session(cp, 1);
  begin perform public.set_invoice_status(inv, 'unpaid'); raise exception 'FAIL: undid a payment with lessons used'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.use_package_session(cp, -1);
  begin perform public.use_package_session(cp, -1); raise exception 'FAIL: below zero'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.use_package_session(cp, 2); raise exception 'FAIL: step of 2'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.set_invoice_status(inv, 'unpaid');
  if (select count(*) from public.customer_packages) <> 0 then raise exception 'FAIL: credits should go with the payment'; end if;
  perform public.set_invoice_status(inv, 'paid', 'paynow');
  if (select count(*) from public.customer_packages) <> 1 then raise exception 'FAIL: paying again gives the credits again'; end if;
  select id into cp from public.customer_packages;
  for i in 1..20 loop perform public.use_package_session(cp, 1); end loop;
  begin perform public.use_package_session(cp, 1); raise exception 'FAIL: above the total'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;

-- front desk: can tick lessons, cannot see packages or invoices, cannot set packages up
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
do $$
declare cp uuid;
begin
  if (select count(*) from public.customer_packages) <> 1 then raise exception 'FAIL: front desk should see the customer''s credits'; end if;
  if (select count(*) from public.packages) <> 0 or (select count(*) from public.invoices) <> 0 then raise exception 'FAIL: front desk sees packages or invoices'; end if;
  select id into cp from public.customer_packages;
  perform public.use_package_session(cp, -1);
  begin insert into public.packages(workspace_id, name, sessions, price_cents) values ('10000000-0000-0000-0000-00000000000a', 'Mine', 1, 1); raise exception 'FAIL: front desk made a package';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
-- another business sees none of it and cannot tick lessons
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1"}';
do $$
begin
  if (select count(*) from public.customer_packages) <> 0 then raise exception 'FAIL: B sees A''s credits'; end if;
  if (select count(*) from public.packages) <> 1 then raise exception 'FAIL: B should see only their own package'; end if;
end $$;
select 'PASS';
rollback;

-- bot packages: the bot and the dashboard see the same packages, invoices and credits.
-- A customer asks for a package in the chat -> an ordinary unpaid invoice (source 'bot') the owner sees, plus an admin alert; asking twice gives the same
-- invoice; no consent / unknown package / another business's contact are refused. When the owner records the payment, the customer's chat and the admin
-- chats get an invoice_paid alert, and the credits show in bot_my_packages. The bot (service_role) is the only one who can call these.
-- Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid');
insert into public.workspaces(id, name) values ('10000000-0000-0000-0000-00000000000a', 'A'), ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.members(workspace_id, user_id, role) values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner');
insert into public.contacts(id, workspace_id, kind, name, phone, consent_at) values
  ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mdm Tan', '91234567', now()),
  ('30000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mr No Consent', '92345678', null),
  ('30000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 'parent', 'Mr Lim', '93456789', now());
insert into public.packages(id, workspace_id, name, sessions, price_cents, active) values
  ('40000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', '10 sessions', 10, 60000, true),
  ('40000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'Old pack', 5, 30000, false),
  ('40000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 'B pack', 5, 10000, true);

set local role service_role;
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; c uuid := '30000000-0000-0000-0000-00000000000a'; pk uuid := '40000000-0000-0000-0000-00000000000a';
        r record; first_inv uuid;
begin
  -- what is for sale: only this business's active packages
  if (select count(*) from public.bot_list_packages(w)) <> 1 or (select name from public.bot_list_packages(w)) <> '10 sessions' then raise exception 'FAIL: bot_list_packages'; end if;
  if (select count(*) from public.bot_my_packages(w, c)) <> 0 or (select count(*) from public.bot_my_invoices(w, c)) <> 0 then raise exception 'FAIL: nothing yet'; end if;

  -- refusals
  begin perform * from public.bot_request_package(w, '30000000-0000-0000-0000-0000000000a2', pk); raise exception 'FAIL: no consent';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform * from public.bot_request_package(w, '30000000-0000-0000-0000-00000000000b', pk); raise exception 'FAIL: another business''s customer';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform * from public.bot_request_package(w, c, '40000000-0000-0000-0000-00000000000b'); raise exception 'FAIL: another business''s package';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform * from public.bot_request_package(w, c, '40000000-0000-0000-0000-0000000000a2'); raise exception 'FAIL: hidden package';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;

  -- the request
  select * into r from public.bot_request_package(w, c, pk);
  first_inv := r.invoice_id;
  if r.number <> 'INV-0001' or r.total_cents <> 60000 or r.already_requested or r.due_on is null then raise exception 'FAIL: request result %', r; end if;
  if (select source from public.invoices where id = first_inv) <> 'bot' then raise exception 'FAIL: invoice should be marked as made by the bot'; end if;
  if (select count(*) from public.notifications where workspace_id = w and kind = 'package_requested' and audience = 'admin' and payload->>'number' = 'INV-0001') <> 1 then raise exception 'FAIL: admin alert'; end if;
  select * into r from public.bot_request_package(w, c, pk);
  if r.invoice_id <> first_inv or not r.already_requested then raise exception 'FAIL: asking twice should give the same invoice'; end if;
  if (select count(*) from public.invoices) <> 1 or (select count(*) from public.notifications where kind = 'package_requested') <> 1 then raise exception 'FAIL: duplicate invoice or alert'; end if;
  if (select number || status from public.bot_my_invoices(w, c)) <> 'INV-0001unpaid' then raise exception 'FAIL: bot_my_invoices'; end if;
  if (select count(*) from public.bot_my_invoices(w, '30000000-0000-0000-0000-00000000000b')) <> 0 then raise exception 'FAIL: another customer''s invoices'; end if;
end $$;

-- the owner sees the same invoice in the dashboard and records the payment
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare inv uuid;
begin
  select id into inv from public.invoices;
  if (select count(*) from public.invoices where source = 'bot' and total_cents = 60000) <> 1 then raise exception 'FAIL: the owner should see the bot''s invoice'; end if;
  perform public.set_invoice_status(inv, 'paid', 'paynow');
end $$;

set local role service_role;
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; c uuid := '30000000-0000-0000-0000-00000000000a';
begin
  if (select count(*) from public.notifications where kind = 'invoice_paid' and audience = 'admin') <> 1 or (select count(*) from public.notifications where kind = 'invoice_paid' and audience = 'parent' and contact_id = c) <> 1
    then raise exception 'FAIL: paid alerts for the admin and the customer'; end if;
  if (select (payload->>'credits')::int from public.notifications where kind = 'invoice_paid' and audience = 'parent') <> 10 then raise exception 'FAIL: credits in the paid alert'; end if;
  if (select sessions_left || '/' || sessions_total from public.bot_my_packages(w, c)) <> '10/10' then raise exception 'FAIL: bot_my_packages after payment'; end if;
  if (select status || receipt_number from public.bot_my_invoices(w, c)) <> 'paidREC-0001' then raise exception 'FAIL: recent payment in bot_my_invoices'; end if;
  if (select count(*) from public.bot_my_packages(w, '30000000-0000-0000-0000-00000000000b')) <> 0 then raise exception 'FAIL: another customer''s credits'; end if;
end $$;

-- nobody but the bot can call these, and the shared core is not exposed at all
set local role authenticated;
do $$
begin
  begin perform * from public.bot_list_packages('10000000-0000-0000-0000-00000000000a'); raise exception 'FAIL: logged-in user called a bot function';
  exception when insufficient_privilege then null; end;
  begin perform public._create_invoice_core('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', '[]'::jsonb, null, '', '', '', 0, 'bot'); raise exception 'FAIL: core exposed';
  exception when insufficient_privilege then null; end;
end $$;
set local role anon;
do $$
begin
  begin perform * from public.bot_request_package('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', '40000000-0000-0000-0000-00000000000a'); raise exception 'FAIL: visitor called a bot function';
  exception when insufficient_privilege then null; end;
end $$;
select 'PASS';
rollback;

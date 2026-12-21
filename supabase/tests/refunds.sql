-- Refunds: money given back is its own permanent entry, never an edit of the payment. At most the net received can be refunded; the lessons not yet used can be taken
-- back with it; a wrong refund can be reversed with a note (lessons put back); a payment cannot be undone from under a refund; an invoice with nothing left received can be
-- voided. Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid'), ('00000000-0000-0000-0000-0000000000a2', 'front-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner-b@test.invalid');
insert into public.workspaces(id, name) values ('10000000-0000-0000-0000-00000000000a', 'A'), ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.members(workspace_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'front_desk'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.contacts(id, workspace_id, kind, name) values ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mdm Tan');
insert into public.packages(id, workspace_id, name, sessions, price_cents) values ('40000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', '10 lessons', 10, 100000);

-- test helper: what the chat sees
create function public._t_refunded(inv uuid) returns int language sql security definer as $f$
  select refunded_cents from public.bot_my_invoices('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a') where id = inv $f$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; c uuid := '30000000-0000-0000-0000-00000000000a'; pk uuid := '40000000-0000-0000-0000-00000000000a';
        a uuid; b uuid; d uuid; e uuid; rid uuid; cp uuid; r record;
        items text := format('[{"description":"10 lessons","quantity":1,"unit_price_cents":100000,"package_id":"%s"}]', pk);
begin
  a := public.create_invoice(w, c, items::jsonb);
  b := public.create_invoice(w, c, items::jsonb);
  d := public.create_invoice(w, c, '[{"description":"plan","quantity":1,"unit_price_cents":90000}]'::jsonb);
  e := public.create_invoice(w, c, '[{"description":"none","quantity":1,"unit_price_cents":1000}]'::jsonb);

  -- nothing to refund yet
  begin perform public.record_refund(e, 100, 'cash', null, 'cancelled'); raise exception 'FAIL: refund with nothing received'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.set_invoice_status(a, 'paid', 'cash');
  perform public.set_invoice_status(b, 'paid', 'paynow');

  -- bad refunds are refused and change nothing
  begin perform public.record_refund(a, 0, 'cash', null, 'cancelled'); raise exception 'FAIL: zero refund'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.record_refund(a, 100001, 'cash', null, 'cancelled'); raise exception 'FAIL: more than received'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.record_refund(a, 100, 'bitcoin', null, 'cancelled'); raise exception 'FAIL: made-up method'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.record_refund(a, 100, 'cash', null, null); raise exception 'FAIL: no reason'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.record_refund(a, 100, 'cash', null, 'other', ' '); raise exception 'FAIL: other without a note'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.record_refund(a, 100, 'cash', current_date + 2, 'cancelled'); raise exception 'FAIL: future date'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (select refunded_cents from public.invoices where id = a) <> 0 or (select count(*) from public.invoice_refunds) <> 0 then raise exception 'FAIL: refused refund left a trace'; end if;

  -- a part refund that also takes back the unused lessons; the invoice stays paid; money received is paid - refunded
  perform public.record_refund(a, 30000, 'paynow', null, 'cancelled', 'Moving away', 'REF-1', true);
  select * into r from public.invoices where id = a;
  if r.status <> 'paid' or r.paid_cents <> 100000 or r.refunded_cents <> 30000 then raise exception 'FAIL: after the refund %', r; end if;
  if (select count(*) from public.customer_packages where invoice_id = a) <> 0 then raise exception 'FAIL: unused lessons kept after the refund'; end if;
  if public._t_refunded(a) <> 30000 then raise exception 'FAIL: chat sees the refund'; end if;
  begin perform public.record_refund(a, 30000, 'paynow', null, 'cancelled', 'Moving away'); raise exception 'FAIL: refund recorded twice'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.record_refund(a, 70001, 'cash', null, 'goodwill'); raise exception 'FAIL: more than the net received'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;

  -- the payment cannot be undone from under a refund; a wrong refund is reversed (with a note) and the lessons come back
  begin perform public.reverse_payment((select id from public.invoice_payments where invoice_id = a), 'mistake'); raise exception 'FAIL: undid a refunded payment'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  select id into rid from public.invoice_refunds where invoice_id = a;
  begin perform public.reverse_refund(rid, ''); raise exception 'FAIL: reversed a refund without a note'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.reverse_refund(rid, 'Entered on the wrong invoice');
  if (select refunded_cents from public.invoices where id = a) <> 0 or (select sessions_total || '/' || sessions_used from public.customer_packages where invoice_id = a) <> '10/0' then raise exception 'FAIL: reversing a refund'; end if;
  begin perform public.reverse_refund(rid, 'again'); raise exception 'FAIL: reversed twice'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (select count(*) from public.invoice_refunds where invoice_id = a) <> 1 then raise exception 'FAIL: reversed refund must stay in the history'; end if;

  -- lessons already used stay used: refunding the rest leaves the used ones on the account
  select id into cp from public.customer_packages where invoice_id = b;
  perform public.use_package_session(cp, 1); perform public.use_package_session(cp, 1); perform public.use_package_session(cp, 1);
  begin perform public.set_invoice_status(b, 'unpaid'); raise exception 'FAIL: undid payment with lessons used'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.record_refund(b, 70000, 'bank_transfer', null, 'not_provided', '', '', true);
  if (select sessions_total || '/' || sessions_used from public.customer_packages where invoice_id = b) <> '3/3' then raise exception 'FAIL: used lessons after refund'; end if;
  perform public.reverse_refund((select id from public.invoice_refunds where invoice_id = b), 'Refund was not actually sent');
  if (select sessions_total || '/' || sessions_used from public.customer_packages where invoice_id = b) <> '10/3' then raise exception 'FAIL: lessons put back keep their used count'; end if;

  -- close an invoice once everything received was refunded; one with money still received cannot be voided
  begin perform public.set_invoice_status(a, 'void'); raise exception 'FAIL: voided with money received'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.record_refund(a, 100000, 'cash', null, 'cancelled', '', '', true);
  if (select count(*) from public.customer_packages where invoice_id = a) <> 0 then raise exception 'FAIL: lessons after a full refund'; end if;
  perform public.set_invoice_status(a, 'void');
  if (select status from public.invoices where id = a) <> 'void' then raise exception 'FAIL: voiding a fully refunded invoice'; end if;
  begin perform public.record_refund(a, 100, 'cash', null, 'goodwill'); raise exception 'FAIL: refund on a void invoice'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;

  -- a deposit refunded on a partly paid invoice
  perform public.record_payment(d, 20000, 'cash');
  perform public.record_refund(d, 20000, 'cash', null, 'cancelled');
  perform public.set_invoice_status(d, 'void');
  if (select status || paid_cents || refunded_cents from public.invoices where id = d) <> 'void2000020000' then raise exception 'FAIL: refunded deposit then void'; end if;
end $$;

-- refunds are permanent, and the invoice and its refunds can never disagree, even for the table owner
reset role;
do $$
declare rid uuid := (select id from public.invoice_refunds where reversed_at is null limit 1);
begin
  begin update public.invoice_refunds set amount_cents = 1 where id = rid; raise exception 'FAIL: edited a refund'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin delete from public.invoice_refunds; raise exception 'FAIL: deleted refunds'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  set constraints all immediate;
  begin insert into public.invoice_refunds(workspace_id, invoice_id, amount_cents, method, refunded_on, reason) select workspace_id, invoice_id, 5, 'cash', current_date, 'goodwill' from public.invoice_refunds where id = rid;
    raise exception 'FAIL: refund without the invoice following'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin update public.invoices set refunded_cents = refunded_cents + 1 where id = (select invoice_id from public.invoice_refunds where id = rid); raise exception 'FAIL: refunded total changed alone'; exception when check_violation then null; when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  set constraints all deferred;
end $$;

-- front desk, another business and the chat key cannot refund or write refunds
set local role service_role;
do $$ begin
  begin insert into public.invoice_refunds(workspace_id, invoice_id, amount_cents, method, refunded_on, reason) select workspace_id, invoice_id, 5, 'cash', current_date, 'goodwill' from public.invoice_refunds limit 1; raise exception 'FAIL: service role wrote a refund'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ declare inv uuid := (select id from public.invoices where total_cents = 100000 and status = 'paid' limit 1); begin
  if inv is null then select id into inv from public.invoices where status = 'paid' limit 1; end if;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2"}', true);
  set local role authenticated;
  begin perform public.record_refund(inv, 100, 'cash', null, 'goodwill'); raise exception 'FAIL: front desk refunded'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1"}', true);
  begin perform public.record_refund(inv, 100, 'cash', null, 'goodwill'); raise exception 'FAIL: another business refunded'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (select count(*) from public.invoice_refunds) <> 0 then raise exception 'FAIL: another business reads refunds'; end if;
end $$;
select 'PASS';
rollback;

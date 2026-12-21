-- Part payments: an invoice can be paid in several payments, set by the business only. The invoice keeps a running total that always equals its
-- live payments; it becomes paid only when they add up to the total; package credits come only then; each payment can be undone on its own;
-- an invoice with payments cannot be voided. Rolls back; "PASS" = all held.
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

-- test helpers that read the alert inbox (the app roles cannot read it directly)
create function public._t_alerts(k text, a text default null) returns int language sql security definer as $f$
  select count(*)::int from public.notifications where kind = k and (a is null or audience = a) $f$;
create function public._t_alert_balance() returns int language sql security definer as $f$
  select (payload->>'balance_cents')::int from public.notifications where kind = 'invoice_part_paid' and audience = 'parent' limit 1 $f$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; c uuid := '30000000-0000-0000-0000-00000000000a'; inv uuid; inv2 uuid; inv3 uuid; r record; p2 uuid;
begin
  inv := public.create_invoice(w, c, '[{"description":"10 lessons","quantity":1,"unit_price_cents":100000,"package_id":"40000000-0000-0000-0000-00000000000a"}]'::jsonb);

  -- a bad amount is refused and nothing changes
  begin perform public.record_payment(inv, 0, 'cash'); raise exception 'FAIL: zero payment'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.record_payment(inv, 100001, 'cash'); raise exception 'FAIL: more than the balance'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.record_payment(inv, -5, 'cash'); raise exception 'FAIL: negative payment'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (select paid_cents from public.invoices where id = inv) <> 0 or (select count(*) from public.invoice_payments) <> 0 then raise exception 'FAIL: refused payment left a trace'; end if;

  -- a deposit: partly paid, gets a receipt number, no credits yet, the team and customer are told it is a part payment
  perform public.record_payment(inv, 20000, 'cash', null, 'No. 12');
  select * into r from public.invoices where id = inv;
  if r.status <> 'unpaid' or r.paid_cents <> 20000 or r.receipt_number is null or r.paid_on is not null or r.payment_method is not null then raise exception 'FAIL: after the deposit %', r; end if;
  if (select count(*) from public.customer_packages) <> 0 then raise exception 'FAIL: credits before fully paid'; end if;
  if public._t_alerts('invoice_part_paid') <> 2 or public._t_alerts('invoice_paid') <> 0 then raise exception 'FAIL: part payment alerts'; end if;
  if public._t_alert_balance() <> 80000 then raise exception 'FAIL: alert balance'; end if;

  -- the rest, in two goes by another method; the last one makes it paid, with the last payment's date and method
  perform public.record_payment(inv, 30000, 'paynow');
  p2 := (select id from public.invoice_payments where invoice_id = inv and method = 'paynow');
  if (select status from public.invoices where id = inv) <> 'unpaid' then raise exception 'FAIL: paid too early'; end if;
  perform public.record_payment(inv, null, 'bank_transfer');   -- null = the whole balance (500.00)
  select * into r from public.invoices where id = inv;
  if r.status <> 'paid' or r.paid_cents <> 100000 or r.payment_method <> 'bank_transfer' or r.paid_on is null then raise exception 'FAIL: after the last payment %', r; end if;
  if (select count(*) from public.customer_packages where invoice_id = inv) <> 1 then raise exception 'FAIL: credits when fully paid'; end if;
  if public._t_alerts('invoice_paid') <> 2 then raise exception 'FAIL: paid alerts'; end if;
  begin perform public.record_payment(inv, 1, 'cash'); raise exception 'FAIL: paid a paid invoice'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;

  -- undo one payment: back to partly paid, credits go, the row stays; the same one cannot be undone twice
  perform public.reverse_payment(p2, 'mistake');
  select * into r from public.invoices where id = inv;
  if r.status <> 'unpaid' or r.paid_cents <> 70000 or r.paid_on is not null then raise exception 'FAIL: after undoing one %', r; end if;
  if (select count(*) from public.customer_packages where invoice_id = inv) <> 0 then raise exception 'FAIL: credits stay after undo'; end if;
  if (select count(*) from public.invoice_payments where invoice_id = inv) <> 3 or (select count(*) from public.invoice_payments where invoice_id = inv and reversed_at is null) <> 2 then raise exception 'FAIL: history kept'; end if;
  begin perform public.reverse_payment(p2, 'mistake'); raise exception 'FAIL: undid twice'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;

  -- paying the balance again does not alert "paid" a second time; a partly paid invoice cannot be voided
  begin perform public.set_invoice_status(inv, 'void'); raise exception 'FAIL: voided with payments'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.set_invoice_status(inv, 'paid', 'cash');    -- "paid" = the whole balance (300.00)
  if (select paid_cents from public.invoices where id = inv) <> 100000 or public._t_alerts('invoice_paid') <> 2 then raise exception 'FAIL: pay balance'; end if;

  -- undo everything, then the invoice can be voided
  perform public.set_invoice_status(inv, 'unpaid');
  if (select paid_cents from public.invoices where id = inv) <> 0 or (select count(*) from public.invoice_payments where invoice_id = inv and reversed_at is null) <> 0 then raise exception 'FAIL: undo all'; end if;
  perform public.set_invoice_status(inv, 'void');

  -- the chat sees the balance
  inv2 := public.create_invoice(w, c, '[{"description":"x","quantity":1,"unit_price_cents":50000}]'::jsonb);
  perform public.record_payment(inv2, 12000, 'paynow');
  inv3 := public.create_invoice(w, c, '[{"description":"y","quantity":1,"unit_price_cents":70000}]'::jsonb);
  perform public.record_payment(inv3, null, 'cash');   -- a fully paid invoice to try to tamper with below
end $$;

-- the invoice and its payments can never disagree: a payment slipped in directly is refused
reset role;
do $$
declare inv uuid := (select id from public.invoices where total_cents = 50000);
begin
  set constraints all immediate;
  begin insert into public.invoice_payments(workspace_id, invoice_id, amount_cents, method, paid_on) values ('10000000-0000-0000-0000-00000000000a', inv, 100, 'cash', current_date);
    raise exception 'FAIL: unmatched payment'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin update public.invoices set paid_cents = 1 where id = inv; raise exception 'FAIL: unmatched total'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  set constraints all deferred;
  -- records are kept: no deleting a payment or a paid invoice, and a paid invoice cannot be flipped back by editing its status
  begin delete from public.invoice_payments where invoice_id = (select id from public.invoices where total_cents = 70000); raise exception 'FAIL: deleted a payment'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin delete from public.invoices where total_cents = 70000; raise exception 'FAIL: deleted an invoice with payments'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin update public.invoices set status = 'unpaid', paid_on = null, payment_method = null where id = (select invoice_id from public.invoice_payments where reversed_at is null group by invoice_id having sum(amount_cents) = 70000 limit 1);
    raise exception 'FAIL: flipped a paid invoice to unpaid'; exception when check_violation then null; end;
  if (select balance_cents from public.bot_my_invoices('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a') where id = inv) <> 38000 then raise exception 'FAIL: bot balance'; end if;
  if (select paid_cents from public.bot_my_invoices('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a') where id = inv) <> 12000 then raise exception 'FAIL: bot paid'; end if;
end $$;

-- front desk and another business cannot record or undo payments
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
do $$ declare inv uuid := (select id from public.invoices where total_cents = 50000); begin
  begin perform public.record_payment(inv, 100, 'cash'); raise exception 'FAIL: front desk recorded'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1"}';
do $$ declare inv uuid; pid uuid; begin
  reset role;
  select id into inv from public.invoices where total_cents = 50000; select id into pid from public.invoice_payments where invoice_id = inv and reversed_at is null;
  set local role authenticated;
  begin perform public.record_payment(inv, 100, 'cash'); raise exception 'FAIL: another business recorded'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.reverse_payment(pid, 'mistake'); raise exception 'FAIL: another business undid'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
select 'PASS';
rollback;

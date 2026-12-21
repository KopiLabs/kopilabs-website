-- The payment ledger: tracking is never lost, and Invoices and Payments always agree.
-- Every payment is a row on its invoice (amount, method, date, who recorded it); undoing marks it reversed instead of erasing it; paying again adds a
-- new row; the app cannot edit or delete rows; and at every step the invoice's total paid matches its live ledger rows exactly (paid = all of the total).
-- Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid'), ('00000000-0000-0000-0000-0000000000a2', 'front-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner-b@test.invalid');
insert into public.workspaces(id, name) values ('10000000-0000-0000-0000-00000000000a', 'A'), ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.members(workspace_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'front_desk'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.contacts(id, workspace_id, kind, name) values ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mdm Tan');

-- the same rule the dashboard relies on, as a query: every invoice agrees with its ledger
create function pg_temp.drift() returns int language sql as $$
  select count(*)::int from public.invoices i where
    i.paid_cents <> (select coalesce(sum(p.amount_cents), 0) from public.invoice_payments p where p.invoice_id = i.id and p.reversed_at is null)
    or (i.status = 'paid' and (i.paid_cents <> i.total_cents or i.paid_on is null))
    or (i.status <> 'paid' and i.paid_on is not null)
    or (i.status = 'void' and i.paid_cents <> 0);
$$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; inv uuid; inv2 uuid; r record;
begin
  inv := public.create_invoice(w, '30000000-0000-0000-0000-00000000000a', '[{"description":"x","quantity":2,"unit_price_cents":5000}]'::jsonb);
  inv2 := public.create_invoice(w, '30000000-0000-0000-0000-00000000000a', '[{"description":"y","quantity":1,"unit_price_cents":700}]'::jsonb);
  if (select count(*) from public.invoice_payments) <> 0 or pg_temp.drift() <> 0 then raise exception 'FAIL: nothing paid yet'; end if;

  perform public.set_invoice_status(inv, 'paid', 'paynow');
  select * into r from public.invoice_payments where invoice_id = inv;
  if r.amount_cents <> 10000 or r.method <> 'paynow' or r.recorded_by_email <> 'owner-a@test.invalid' or r.reversed_at is not null then raise exception 'FAIL: ledger row %', r; end if;
  if pg_temp.drift() <> 0 then raise exception 'FAIL: drift after paying'; end if;

  perform public.set_invoice_status(inv, 'unpaid');
  select * into r from public.invoice_payments where invoice_id = inv;
  if r.id is null or r.reversed_at is null or r.reversed_by_email <> 'owner-a@test.invalid' then raise exception 'FAIL: the undone payment must be kept, marked reversed'; end if;
  if (select paid_on from public.invoices where id = inv) is not null or pg_temp.drift() <> 0 then raise exception 'FAIL: drift after undo'; end if;

  perform public.set_invoice_status(inv, 'paid', 'cash');
  if (select count(*) from public.invoice_payments where invoice_id = inv) <> 2 or (select count(*) from public.invoice_payments where invoice_id = inv and reversed_at is null) <> 1 then raise exception 'FAIL: history should keep both rows'; end if;
  if pg_temp.drift() <> 0 then raise exception 'FAIL: drift after paying again'; end if;

  perform public.set_invoice_status(inv2, 'void');
  if (select count(*) from public.invoice_payments where invoice_id = inv2) <> 0 or pg_temp.drift() <> 0 then raise exception 'FAIL: void invoice has no payment'; end if;

  -- the app cannot rewrite or remove history
  begin delete from public.invoice_payments; raise exception 'FAIL: deleted a payment'; exception when insufficient_privilege then null; end;
  begin update public.invoice_payments set amount_cents = 1; raise exception 'FAIL: edited a payment'; exception when insufficient_privilege then null; end;
  begin insert into public.invoice_payments(workspace_id, invoice_id, amount_cents, method, paid_on) values (w, inv2, 1, 'cash', current_date); raise exception 'FAIL: wrote a payment directly'; exception when insufficient_privilege then null; end;
end $$;

-- even the table owner cannot change a recorded payment, or reverse one twice
reset role;
do $$
declare id1 uuid;
begin
  select id into id1 from public.invoice_payments where reversed_at is not null limit 1;
  begin update public.invoice_payments set amount_cents = 1 where id = id1; raise exception 'FAIL: edited a reversed payment'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  select id into id1 from public.invoice_payments where reversed_at is null limit 1;
  begin update public.invoice_payments set amount_cents = 1 where id = id1; raise exception 'FAIL: edited a live payment'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  -- a payment added without the invoice's running total following it is refused (the invoice and its payments can never disagree)
  set constraints all immediate;
  begin insert into public.invoice_payments(workspace_id, invoice_id, amount_cents, method, paid_on) select workspace_id, invoice_id, 5, 'cash', current_date from public.invoice_payments where id = id1;
    raise exception 'FAIL: payment without the invoice following'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  set constraints all deferred;
end $$;

-- who can read the ledger: owner yes; front desk and another business no
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$ begin if (select count(*) from public.invoice_payments) <> 2 then raise exception 'FAIL: owner should read both rows'; end if; end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
do $$ begin if (select count(*) from public.invoice_payments) <> 0 then raise exception 'FAIL: front desk reads the ledger'; end if; end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1"}';
do $$ begin if (select count(*) from public.invoice_payments) <> 0 then raise exception 'FAIL: another business reads the ledger'; end if; end $$;
select 'PASS';
rollback;

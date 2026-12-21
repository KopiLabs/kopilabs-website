-- Money safety, from what goes wrong in other invoicing systems: the same payment keyed in twice, an undo with no explanation (cash skimming), a script deleting
-- invoices or payments, and the chat's service key writing to the money tables. Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid');
insert into public.workspaces(id, name) values ('10000000-0000-0000-0000-00000000000a', 'A');
insert into public.members(workspace_id, user_id, role) values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner');
insert into public.contacts(id, workspace_id, kind, name) values ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mdm Tan');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; c uuid := '30000000-0000-0000-0000-00000000000a'; a uuid; b uuid; pid uuid; r record;
begin
  a := public.create_invoice(w, c, '[{"description":"x","quantity":1,"unit_price_cents":100000}]'::jsonb);
  b := public.create_invoice(w, c, '[{"description":"y","quantity":1,"unit_price_cents":100000}]'::jsonb);

  -- the same payment twice in a row (two staff, two tabs, a double click) is refused; a different amount or method is fine
  perform public.record_payment(a, 20000, 'cash');
  begin perform public.record_payment(a, 20000, 'cash'); raise exception 'FAIL: duplicate payment'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.record_payment(a, 20001, 'cash');
  perform public.record_payment(a, 20000, 'card');
  -- the same transaction reference on one invoice is refused (any capitals), but one transfer can pay two invoices
  perform public.record_payment(a, 5000, 'paynow', null, 'DBS-1');
  begin perform public.record_payment(a, 6000, 'paynow', null, 'dbs-1'); raise exception 'FAIL: duplicate reference'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.record_payment(b, 6000, 'paynow', null, 'DBS-1');
  if (select paid_cents from public.invoices where id = a) <> 65001 then raise exception 'FAIL: paid after duplicates refused'; end if;

  -- an undo must say why
  select id into pid from public.invoice_payments where invoice_id = a and amount_cents = 20001;
  begin perform public.reverse_payment(pid, null); raise exception 'FAIL: undo without a reason'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.reverse_payment(pid, 'because'); raise exception 'FAIL: made-up reason'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.reverse_payment(pid, 'other', ' '); raise exception 'FAIL: other without a note'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.reverse_payment(pid, 'refunded', 'Customer withdrew from the course');
  select * into r from public.invoice_payments where id = pid;
  if r.reversed_reason <> 'refunded' or r.reversed_note <> 'Customer withdrew from the course' or r.reversed_by_email <> 'owner-a@test.invalid' then raise exception 'FAIL: reason kept %', r; end if;
  perform public.set_invoice_status(a, 'unpaid');   -- undo all: kept with a reason too
  if (select count(*) from public.invoice_payments where invoice_id = a and reversed_at is not null and reversed_reason is not null) <> 4 then raise exception 'FAIL: every undone payment has a reason'; end if;

  -- the owner cannot delete an invoice or a payment, and the app roles cannot touch the tables at all
  begin delete from public.invoices where id = b; raise exception 'FAIL: deleted an invoice'; exception when insufficient_privilege then null; end;
end $$;

reset role;
do $$
declare b uuid := (select id from public.invoices where total_cents = 100000 order by seq desc limit 1);
begin
  -- even the table owner: no deleting invoices (void instead), no deleting payments, no giving a reason to a live payment, no changing a reason later
  begin delete from public.invoices where id = b; raise exception 'FAIL: script deleted an invoice'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin delete from public.invoice_payments; raise exception 'FAIL: script deleted payments'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin update public.invoice_payments set reversed_reason = 'mistake' where reversed_at is null; raise exception 'FAIL: reason on a live payment'; exception when check_violation then null; end;
  begin update public.invoice_payments set reversed_reason = 'mistake' where reversed_reason = 'refunded'; raise exception 'FAIL: changed a reason'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;

-- the chat's service key can read the money tables but not write them
set local role service_role;
do $$ begin
  if (select count(*) from public.invoices) = 0 then raise exception 'FAIL: service role cannot read invoices'; end if;
  begin update public.invoices set total_cents = 1; raise exception 'FAIL: service role edited an invoice'; exception when insufficient_privilege then null; end;
  begin insert into public.invoice_payments(workspace_id, invoice_id, amount_cents, method, paid_on) select workspace_id, id, 1, 'cash', current_date from public.invoices limit 1; raise exception 'FAIL: service role added a payment'; exception when insufficient_privilege then null; end;
  begin delete from public.invoice_items; raise exception 'FAIL: service role deleted items'; exception when insufficient_privilege then null; end;
  begin update public.invoice_instalments set amount_cents = 1; raise exception 'FAIL: service role edited a plan'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- removing a whole business still works, and takes its invoices and payments with it
do $$ begin
  delete from public.workspaces where id = '10000000-0000-0000-0000-00000000000a';
  if (select count(*) from public.invoices) <> 0 or (select count(*) from public.invoice_payments) <> 0 then raise exception 'FAIL: business removal'; end if;
end $$;
select 'PASS';
rollback;

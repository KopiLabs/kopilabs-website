-- invoices: owner/admin create numbered invoices (INV-0001, 0002 ...) with the total worked out by the database; the customer's name is copied
-- onto the invoice and survives the customer being deleted; front desk, tutors and other businesses can neither create nor see invoices;
-- bad items, a past due date and another business's customer are refused; unpaid -> paid -> unpaid and unpaid -> void work, void is final;
-- nobody can write the tables directly. Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000a2', 'front-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000a3', 'admin-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner-b@test.invalid');
insert into public.workspaces(id, name) values ('10000000-0000-0000-0000-00000000000a', 'A'), ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.members(workspace_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'front_desk'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3', 'admin'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.contacts(id, workspace_id, kind, name, phone) values
  ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mdm Tan', '91234567'),
  ('30000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 'parent', 'Mr Lim', '98765432');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; c uuid := '30000000-0000-0000-0000-00000000000a'; i1 uuid; i2 uuid;
begin
  i1 := public.create_invoice(w, c, '[{"description":"Maths, 4 lessons","quantity":4,"unit_price_cents":5000},{"description":"Registration","quantity":1,"unit_price_cents":2550}]', null, '  Thank you  ');
  if (select number from public.invoices where id = i1) <> 'INV-0001' then raise exception 'FAIL: first number'; end if;
  if (select total_cents from public.invoices where id = i1) <> 22550 then raise exception 'FAIL: total should be 4 x 5000 + 2550'; end if;
  if (select notes from public.invoices where id = i1) <> 'Thank you' then raise exception 'FAIL: note not trimmed'; end if;
  if (select customer_name || customer_phone from public.invoices where id = i1) <> 'Mdm Tan91234567' then raise exception 'FAIL: customer not copied'; end if;
  if (select count(*) from public.invoice_items where invoice_id = i1) <> 2 then raise exception 'FAIL: two lines'; end if;
  i2 := public.create_invoice(w, c, '[{"description":"Maths","quantity":1,"unit_price_cents":5000}]', (now() at time zone 'Asia/Singapore')::date + 14, '', ' PO-77 ', ' 1 Test Road ', 1000);
  if (select subtotal_cents || '/' || discount_cents || '/' || total_cents || '/' || reference || '/' || customer_address from public.invoices where id = i2) <> '5000/1000/4000/PO-77/1 Test Road' then raise exception 'FAIL: discount, reference or address'; end if;
  begin perform public.create_invoice(w, c, '[{"description":"x","quantity":1,"unit_price_cents":100}]', null, '', '', '', 101); raise exception 'FAIL: discount above the items'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.create_invoice(w, c, '[{"description":"x","quantity":1,"unit_price_cents":100}]', null, '', '', '', -1); raise exception 'FAIL: negative discount'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (select number from public.invoices where id = i2) <> 'INV-0002' then raise exception 'FAIL: second number'; end if;
  -- bad input
  begin perform public.create_invoice(w, c, '[]'); raise exception 'FAIL: no items'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.create_invoice(w, c, '[{"description":"","quantity":1,"unit_price_cents":100}]'); raise exception 'FAIL: empty description'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.create_invoice(w, c, '[{"description":"x","quantity":0,"unit_price_cents":100}]'); raise exception 'FAIL: zero quantity'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.create_invoice(w, c, '[{"description":"x","quantity":"many","unit_price_cents":100}]'); raise exception 'FAIL: text quantity'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.create_invoice(w, c, '[{"description":"x","quantity":1,"unit_price_cents":-5}]'); raise exception 'FAIL: negative price'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.create_invoice(w, c, '[{"description":"x","quantity":1,"unit_price_cents":100}]', (now() at time zone 'Asia/Singapore')::date - 1); raise exception 'FAIL: past due date'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.create_invoice(w, '30000000-0000-0000-0000-00000000000b', '[{"description":"x","quantity":1,"unit_price_cents":100}]'); raise exception 'FAIL: another business''s customer'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.create_invoice('10000000-0000-0000-0000-00000000000b', c, '[{"description":"x","quantity":1,"unit_price_cents":100}]'); raise exception 'FAIL: another business'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (select count(*) from public.invoices where workspace_id = w) <> 2 then raise exception 'FAIL: a refused invoice left a row behind'; end if;
  -- status
  begin perform public.set_invoice_status(i1, 'paid'); raise exception 'FAIL: paid without a method'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.set_invoice_status(i1, 'paid', 'gold'); raise exception 'FAIL: unknown method'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.set_invoice_status(i1, 'paid', 'cash', (now() at time zone 'Asia/Singapore')::date + 1); raise exception 'FAIL: paid in the future'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.set_invoice_status(i1, 'paid', 'cash', (now() at time zone 'Asia/Singapore')::date - 5); raise exception 'FAIL: paid before it was issued'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.set_invoice_status(i1, 'paid', 'cash');
  if (select status || payment_method || receipt_number from public.invoices where id = i1) <> 'paidcashREC-0001' or (select paid_on from public.invoices where id = i1) is null then raise exception 'FAIL: paid, method or receipt number'; end if;
  begin perform public.set_invoice_status(i1, 'void'); raise exception 'FAIL: voided a paid invoice'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.set_invoice_status(i1, 'unpaid');
  if (select paid_on from public.invoices where id = i1) is not null or (select payment_method from public.invoices where id = i1) is not null then raise exception 'FAIL: paid date and method should clear'; end if;
  if (select receipt_number from public.invoices where id = i1) <> 'REC-0001' then raise exception 'FAIL: the receipt number is kept'; end if;
  perform public.set_invoice_status(i1, 'paid', 'paynow', (now() at time zone 'Asia/Singapore')::date);
  if (select receipt_number from public.invoices where id = i1) <> 'REC-0001' then raise exception 'FAIL: paying again reuses the receipt number'; end if;
  perform public.set_invoice_status(i1, 'unpaid');
  perform public.set_invoice_status(i2, 'void');
  begin perform public.set_invoice_status(i2, 'paid'); raise exception 'FAIL: void should be final'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  -- nobody writes the tables directly
  begin insert into public.invoices(workspace_id, seq, number, customer_name, issued_on) values (w, 99, 'X', 'X', current_date); raise exception 'FAIL: direct insert';
  exception when insufficient_privilege then null; end;
  begin update public.invoices set total_cents = 1 where id = i1; raise exception 'FAIL: direct update';
  exception when insufficient_privilege then null; end;
  begin delete from public.invoices where id = i1; raise exception 'FAIL: direct delete';
  exception when insufficient_privilege then null; end;
end $$;

-- an admin can; front desk cannot create or see
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a3"}';
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; c uuid := '30000000-0000-0000-0000-00000000000a'; a3 uuid;
begin
  a3 := public.create_invoice(w, c, '[{"description":"x","quantity":1,"unit_price_cents":100}]');
  if a3 is null then raise exception 'FAIL: admin'; end if;
  perform public.set_invoice_status(a3, 'paid', 'card');
  if (select receipt_number from public.invoices where id = a3) <> 'REC-0002' then raise exception 'FAIL: the next receipt number'; end if;
  if (select count(*) from public.invoices) <> 3 or (select count(*) from public.invoice_items) <> 4 then raise exception 'FAIL: admin should see the 3 invoices and 4 lines'; end if;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; c uuid := '30000000-0000-0000-0000-00000000000a';
begin
  begin perform public.create_invoice(w, c, '[{"description":"x","quantity":1,"unit_price_cents":100}]'); raise exception 'FAIL: front desk created';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (select count(*) from public.invoices) <> 0 or (select count(*) from public.invoice_items) <> 0 then raise exception 'FAIL: front desk sees money'; end if;
  begin perform public.set_invoice_status((select id from public.invoices limit 1), 'paid'); raise exception 'FAIL: front desk changed one';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
-- another business sees nothing of A's
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1"}';
do $$
begin
  if (select count(*) from public.invoices) <> 0 then raise exception 'FAIL: B sees A''s invoices'; end if;
  if public.create_invoice('10000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-00000000000b', '[{"description":"x","quantity":1,"unit_price_cents":100}]') is null then raise exception 'FAIL: B'; end if;
  if (select number from public.invoices) <> 'INV-0001' then raise exception 'FAIL: numbering is per business'; end if;
end $$;

-- deleting the customer keeps the invoice, with the name that was on it
reset role;
do $$
begin
  delete from public.contacts where id = '30000000-0000-0000-0000-00000000000a';
  if (select count(*) from public.invoices where workspace_id = '10000000-0000-0000-0000-00000000000a' and contact_id is null and customer_name = 'Mdm Tan') <> 3 then
    raise exception 'FAIL: invoices should be kept with the customer name';
  end if;
end $$;

-- Payments reads paid invoices, so they must always be complete: a paid invoice has a date and a method, any other has neither (even if written to directly)
reset role;
do $$
declare inv uuid;
begin
  select id into inv from public.invoices where workspace_id = '10000000-0000-0000-0000-00000000000a' and status = 'unpaid' limit 1;
  begin update public.invoices set status = 'paid' where id = inv; raise exception 'FAIL: paid without a date and method';
  exception when check_violation then null; end;
  begin update public.invoices set paid_on = current_date, payment_method = 'cash' where id = inv; raise exception 'FAIL: unpaid with a payment';
  exception when check_violation then null; end;
  if exists (select 1 from public.invoices where (status = 'paid') <> (paid_on is not null and payment_method is not null)) then raise exception 'FAIL: inconsistent paid invoice'; end if;
end $$;
select 'PASS';
rollback;

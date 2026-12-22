-- Invoice and receipt numbers past 9,999 stay unique and keep their zeros below it: INV-0001 ... INV-9999, INV-10000, INV-10001 (never INV-1000 twice), and the same for
-- receipts. Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid');
insert into public.workspaces(id, name) values ('10000000-0000-0000-0000-00000000000a', 'A');
insert into public.members(workspace_id, user_id, role) values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner');
insert into public.contacts(id, workspace_id, kind, name) values ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mdm Tan');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; c uuid := '30000000-0000-0000-0000-00000000000a';
        it jsonb := '[{"description":"x","quantity":1,"unit_price_cents":1000}]'; a uuid; b uuid; d uuid; e uuid;
begin
  a := public.create_invoice(w, c, it);
  if (select number from public.invoices where id = a) <> 'INV-0001' then raise exception 'FAIL: first number'; end if;
  reset role;
  update public.invoices set seq = 9998, number = 'INV-9998' where id = a;   -- a business that has issued 9,998 invoices
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
  b := public.create_invoice(w, c, it);
  d := public.create_invoice(w, c, it);
  e := public.create_invoice(w, c, it);
  if (select string_agg(number, ',' order by seq) from public.invoices where id in (a, b, d, e)) <> 'INV-9998,INV-9999,INV-10000,INV-10001' then
    raise exception 'FAIL: numbers around 10,000: %', (select string_agg(number, ',' order by seq) from public.invoices where id in (a, b, d, e)); end if;
  if (select count(distinct number) from public.invoices) <> 4 then raise exception 'FAIL: duplicate invoice numbers'; end if;

  -- receipts: the same rule
  perform public.set_invoice_status(a, 'paid', 'cash');
  reset role;
  update public.invoices set receipt_seq = 9999, receipt_number = 'REC-9999' where id = a;
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
  perform public.set_invoice_status(b, 'paid', 'cash');
  perform public.set_invoice_status(d, 'paid', 'cash');
  if (select string_agg(receipt_number, ',' order by receipt_seq) from public.invoices where receipt_number is not null) <> 'REC-9999,REC-10000,REC-10001' then
    raise exception 'FAIL: receipt numbers around 10,000: %', (select string_agg(receipt_number, ',' order by receipt_seq) from public.invoices where receipt_number is not null); end if;
end $$;
select 'PASS';
rollback;

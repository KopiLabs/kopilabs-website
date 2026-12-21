-- Payment reference and proof of payment: an optional reference (cash: the number on their own paper receipt; PayNow or bank: the transaction reference)
-- and an optional photo or slip, kept permanently with the payment. The files live in a private bucket that only owner and admin of that business can
-- read or add to; a proof can only point into its own invoice's folder; and neither can be changed after the payment is recorded. Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid'), ('00000000-0000-0000-0000-0000000000a2', 'front-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner-b@test.invalid');
insert into public.workspaces(id, name) values ('10000000-0000-0000-0000-00000000000a', 'A'), ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.members(workspace_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'front_desk'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.contacts(id, workspace_id, kind, name) values ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mdm Tan');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare w text := '10000000-0000-0000-0000-00000000000a'; inv uuid; inv2 uuid; r record;
begin
  inv  := public.create_invoice(w::uuid, '30000000-0000-0000-0000-00000000000a', '[{"description":"x","quantity":1,"unit_price_cents":5000}]'::jsonb);
  inv2 := public.create_invoice(w::uuid, '30000000-0000-0000-0000-00000000000a', '[{"description":"y","quantity":1,"unit_price_cents":6000}]'::jsonb);

  -- a bad reference or a proof from somewhere else is refused, and the invoice stays unpaid
  begin perform public.set_invoice_status(inv, 'paid', 'cash', null, repeat('x', 101)); raise exception 'FAIL: long reference'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.set_invoice_status(inv, 'paid', 'paynow', null, 'T1', jsonb_build_array(jsonb_build_object('path', w || '/' || inv2 || '/slip.jpg', 'name', 'slip.jpg'))); raise exception 'FAIL: proof from another invoice'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.set_invoice_status(inv, 'paid', 'paynow', null, 'T1', jsonb_build_array(jsonb_build_object('path', '10000000-0000-0000-0000-00000000000b/' || inv || '/slip.jpg', 'name', 'slip.jpg'))); raise exception 'FAIL: proof in another business'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.set_invoice_status(inv, 'paid', 'paynow', null, 'T1', (select jsonb_agg(jsonb_build_object('path', w || '/' || inv || '/' || g || '.jpg', 'name', 'f')) from generate_series(1, 6) g)); raise exception 'FAIL: six files'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (select status from public.invoices where id = inv) <> 'unpaid' then raise exception 'FAIL: refused payment changed the invoice'; end if;

  -- cash with the number from their paper receipt, no file; then PayNow with a reference and a proof
  perform public.set_invoice_status(inv, 'paid', 'cash', null, '  No. 00231 ');
  select * into r from public.invoice_payments where invoice_id = inv;
  if r.reference <> 'No. 00231' or jsonb_array_length(r.proofs) <> 0 then raise exception 'FAIL: cash reference %', r; end if;
  perform public.set_invoice_status(inv2, 'paid', 'paynow', null, 'DBS-889', jsonb_build_array(
    jsonb_build_object('path', w || '/' || inv2 || '/abc.jpg', 'name', 'slip.jpg'), jsonb_build_object('path', w || '/' || inv2 || '/def.pdf', 'name', 'statement.pdf')));
  select * into r from public.invoice_payments where invoice_id = inv2;
  if r.reference <> 'DBS-889' or jsonb_array_length(r.proofs) <> 2 or r.proofs->0->>'path' <> w || '/' || inv2 || '/abc.jpg' or r.proofs->1->>'name' <> 'statement.pdf' then raise exception 'FAIL: proofs stored %', r; end if;

  -- undoing keeps the reference and the proof in the history
  perform public.set_invoice_status(inv2, 'unpaid');
  select * into r from public.invoice_payments where invoice_id = inv2;
  if r.reversed_at is null or r.reference <> 'DBS-889' or jsonb_array_length(r.proofs) <> 2 then raise exception 'FAIL: reversed payment lost its proofs'; end if;

  -- the owner (and admin) can add and read proof files in their own business's folder
  insert into storage.objects(bucket_id, name) values ('payment-proofs', w || '/' || inv2 || '/abc.jpg');
  if (select count(*) from storage.objects where bucket_id = 'payment-proofs') <> 1 then raise exception 'FAIL: owner reads own proof'; end if;
  begin insert into storage.objects(bucket_id, name) values ('payment-proofs', '10000000-0000-0000-0000-00000000000b/' || inv || '/x.jpg'); raise exception 'FAIL: wrote into another business';
  exception when insufficient_privilege then null; end;
end $$;

-- the recorded reference and proof cannot be changed, even by the table owner
reset role;
do $$
begin
  begin update public.invoice_payments set reference = 'changed' where reference = 'DBS-889'; raise exception 'FAIL: edited a reference'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin update public.invoice_payments set proofs = '[]' where reference = 'DBS-889'; raise exception 'FAIL: removed the proofs'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;

-- front desk and other businesses see no proofs, and cannot add any
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
do $$ begin
  if (select count(*) from storage.objects where bucket_id = 'payment-proofs') <> 0 then raise exception 'FAIL: front desk reads proofs'; end if;
  begin insert into storage.objects(bucket_id, name) values ('payment-proofs', '10000000-0000-0000-0000-00000000000a/x/y.jpg'); raise exception 'FAIL: front desk uploaded'; exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1"}';
do $$ begin
  if (select count(*) from storage.objects where bucket_id = 'payment-proofs') <> 0 then raise exception 'FAIL: another business reads proofs'; end if;
end $$;
select 'PASS';
rollback;

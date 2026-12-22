-- bot_receipt_link: gives the bot the customer's private link and receipt number once a payment exists (part or full), the same link as the invoice's;
-- nothing for an invoice with no payment, a void invoice, a payment that was undone, or another business; service role only. Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid'), ('00000000-0000-0000-0000-0000000000b1', 'owner-b@test.invalid');
insert into public.workspaces(id, name) values ('10000000-0000-0000-0000-00000000000a', 'A'), ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.members(workspace_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.contacts(id, workspace_id, kind, name) values ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mdm Tan');

create temp table t(k text primary key, v text);
grant all on t to authenticated, service_role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; c uuid := '30000000-0000-0000-0000-00000000000a';
        it jsonb := '[{"description":"x","quantity":1,"unit_price_cents":10000}]'; a uuid; b uuid; d uuid; e uuid; f uuid;
begin
  a := public.create_invoice(w, c, it); b := public.create_invoice(w, c, it); d := public.create_invoice(w, c, it); e := public.create_invoice(w, c, it); f := public.create_invoice(w, c, it);
  insert into t values ('a', a::text), ('b', b::text), ('d', d::text), ('e', e::text), ('f', f::text), ('link_a', public.get_invoice_link(a));
  perform public.record_payment(a, 4000, 'cash');           -- part payment
  perform public.record_payment(b, null, 'cash');           -- paid in full
  perform public.record_payment(d, null, 'cash');           -- will be voided
  perform public.record_payment(e, null, 'cash');           -- payment will be undone
  perform public.reverse_payment((select id from public.invoice_payments where invoice_id = e), 'mistake');
  perform public.record_refund(d, 10000, 'cash', null, 'cancelled');   -- refunded in full, then voided: its link is switched off for good
  perform public.set_invoice_status(d, 'void');
end $$;
reset role;

set local role service_role;
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; wb uuid := '10000000-0000-0000-0000-00000000000b'; r record;
        a uuid := (select v::uuid from t where k = 'a'); b uuid := (select v::uuid from t where k = 'b'); d uuid := (select v::uuid from t where k = 'd');
        e uuid := (select v::uuid from t where k = 'e'); f uuid := (select v::uuid from t where k = 'f');
begin
  select * into r from public.bot_receipt_link(w, a);
  if r.link_token is distinct from (select v from t where k = 'link_a') then raise exception 'FAIL: not the invoice''s own link'; end if;
  if r.receipt_number !~ '^REC-\d{4,}$' or r.invoice_number !~ '^INV-\d{4,}$' or r.paid_cents <> 4000 or r.balance_cents <> 6000 then raise exception 'FAIL: part payment fields: %', r; end if;
  select * into r from public.bot_receipt_link(w, b);
  if r.link_token !~ '^[0-9a-f]{64}$' or r.paid_cents <> 10000 or r.balance_cents <> 0 then raise exception 'FAIL: paid in full fields: %', r; end if;
  if (select count(*) from public.bot_receipt_link(w, b)) <> 1 or (select link_token from public.bot_receipt_link(w, b)) <> r.link_token then raise exception 'FAIL: link changed between calls'; end if;
  if exists (select 1 from public.bot_receipt_link(w, f)) then raise exception 'FAIL: link given for an invoice with no payment'; end if;
  if exists (select 1 from public.bot_receipt_link(w, d)) then raise exception 'FAIL: link given for a void invoice'; end if;
  if exists (select 1 from public.bot_receipt_link(w, e)) then raise exception 'FAIL: link given after the payment was undone'; end if;
  if exists (select 1 from public.bot_receipt_link(wb, a)) then raise exception 'FAIL: another business got the link'; end if;
  if exists (select 1 from public.bot_receipt_link(w, gen_random_uuid())) then raise exception 'FAIL: unknown invoice returned a row'; end if;
end $$;

-- nobody but the service role may call it
set local role authenticated;
do $$ begin
  begin perform public.bot_receipt_link('10000000-0000-0000-0000-00000000000a', gen_random_uuid()); raise exception 'FAIL: signed-in staff can call the bot function';
  exception when insufficient_privilege then null; end;
end $$;
set local role anon;
do $$ begin
  begin perform public.bot_receipt_link('10000000-0000-0000-0000-00000000000a', gen_random_uuid()); raise exception 'FAIL: anonymous can call the bot function';
  exception when insufficient_privilege then null; end;
end $$;
select 'PASS';
rollback;

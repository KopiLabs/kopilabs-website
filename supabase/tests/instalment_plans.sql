-- Monthly payment plans: an invoice split into equal monthly instalments by the business only; the instalments always add up to the total (cents left over go
-- on the last one), the plan locks at the first payment, and what is due next is worked out from the payments received. Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid'), ('00000000-0000-0000-0000-0000000000a2', 'front-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner-b@test.invalid');
insert into public.workspaces(id, name) values ('10000000-0000-0000-0000-00000000000a', 'A'), ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.members(workspace_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'front_desk'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.contacts(id, workspace_id, kind, name) values ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mdm Tan');

-- test helper: what the chat would see as due next (the bot function is for the service role only)
create function public._t_next(inv uuid) returns table(nd_cents int, nd_on date) language sql security definer as $f$
  select next_due_cents, next_due_on from public.bot_my_invoices('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a') where id = inv $f$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; c uuid := '30000000-0000-0000-0000-00000000000a'; inv uuid; inv2 uuid; r record; today date;
begin
  today := (now() at time zone 'Asia/Singapore')::date;
  inv := public.create_invoice(w, c, '[{"description":"Annual plan","quantity":1,"unit_price_cents":100001}]'::jsonb);   -- $1,000.01 does not split evenly by 3

  -- the split: equal, the last takes the leftover cent, monthly dates (the end of a short month does not drift)
  perform public.set_invoice_plan(inv, 3, date '2099-01-31');
  if (select string_agg(amount_cents::text, ',' order by seq) from public.invoice_instalments where invoice_id = inv) <> '33333,33333,33335' then raise exception 'FAIL: split amounts'; end if;
  if (select string_agg(due_on::text, ',' order by seq) from public.invoice_instalments where invoice_id = inv) <> '2099-01-31,2099-02-28,2099-03-31' then raise exception 'FAIL: due dates'; end if;
  if (select sum(amount_cents) from public.invoice_instalments where invoice_id = inv) <> 100001 then raise exception 'FAIL: plan does not add up'; end if;
  if (select due_on from public.invoices where id = inv) <> date '2099-03-31' then raise exception 'FAIL: invoice due on the last instalment'; end if;

  -- changing the plan before any payment replaces it; 1 month removes it
  perform public.set_invoice_plan(inv, 4, date '2099-01-15');
  if (select count(*) from public.invoice_instalments where invoice_id = inv) <> 4 then raise exception 'FAIL: replace plan'; end if;
  perform public.set_invoice_plan(inv, 1);
  if (select count(*) from public.invoice_instalments where invoice_id = inv) <> 0 then raise exception 'FAIL: remove plan'; end if;

  -- bad plans
  begin perform public.set_invoice_plan(inv, 25); raise exception 'FAIL: 25 months'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.set_invoice_plan(inv, 0); raise exception 'FAIL: 0 months'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.set_invoice_plan(inv, 3, today - 400); raise exception 'FAIL: first due before the invoice date'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  inv2 := public.create_invoice(w, c, '[{"description":"tiny","quantity":1,"unit_price_cents":2}]'::jsonb);
  begin perform public.set_invoice_plan(inv2, 3); raise exception 'FAIL: too small to split'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;

  -- $900 over 3 months; pay in uneven amounts: the next due follows the money
  inv2 := public.create_invoice(w, c, '[{"description":"Plan","quantity":1,"unit_price_cents":90000}]'::jsonb);
  perform public.set_invoice_plan(inv2, 3, today);
  perform public.record_payment(inv2, 10000, 'cash');                        -- $100 of the first $300
  if (select nd_cents from public._t_next(inv2)) is distinct from 20000 then raise exception 'FAIL: next due after a part of the first'; end if;
  perform public.record_payment(inv2, 40000, 'paynow');                      -- $500 in all: first done, $200 into the second
  select nd_cents, nd_on into r from public._t_next(inv2);
  if r.nd_cents <> 10000 or r.nd_on <> (today + interval '1 month')::date then raise exception 'FAIL: next due in the middle of the second %', r; end if;

  -- the plan is locked now
  begin perform public.set_invoice_plan(inv2, 2); raise exception 'FAIL: changed plan after a payment'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.set_invoice_plan(inv2, 1); raise exception 'FAIL: removed plan after a payment'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;

  -- undoing a payment moves what is due back; paying everything leaves nothing due
  perform public.reverse_payment((select id from public.invoice_payments where invoice_id = inv2 and amount_cents = 40000), 'mistake');
  if (select nd_cents from public._t_next(inv2)) <> 20000 then raise exception 'FAIL: next due after undo'; end if;
  perform public.record_payment(inv2, null, 'cash');
  if (select nd_cents from public._t_next(inv2)) is not null then raise exception 'FAIL: something due on a paid invoice'; end if;

  -- an invoice with no plan has nothing in the next-due fields
  inv := public.create_invoice(w, c, '[{"description":"One off","quantity":1,"unit_price_cents":5000}]'::jsonb);
  if (select nd_cents from public._t_next(inv)) is not null then raise exception 'FAIL: next due without a plan'; end if;

  inv := public.create_invoice(w, c, '[{"description":"Open plan","quantity":1,"unit_price_cents":30000}]'::jsonb);
  perform public.set_invoice_plan(inv, 3, today);

  -- a paid or void invoice cannot be given a plan
  begin perform public.set_invoice_plan(inv2, 3); raise exception 'FAIL: plan on a paid invoice'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;

-- the plan can never disagree with the invoice or be edited after a payment, even by the table owner
reset role;
do $$
declare inv uuid := (select i.id from public.invoices i where i.total_cents = 90000);
begin
  begin update public.invoice_instalments set amount_cents = amount_cents + 1 where invoice_id = inv; raise exception 'FAIL: edited a plan after payment'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin delete from public.invoice_instalments where invoice_id = inv; raise exception 'FAIL: deleted a plan after payment'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
do $$
declare inv uuid := (select i.id from public.invoices i where i.total_cents = 30000);
begin
  -- an unpaid invoice with a plan: changing its total, or one instalment alone, is refused (checked when the transaction ends; made immediate here)
  set constraints all immediate;
  begin update public.invoices set total_cents = 30001, subtotal_cents = 30001 where id = inv; raise exception 'FAIL: total changed under the plan'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin update public.invoice_instalments set amount_cents = amount_cents + 1 where invoice_id = inv and seq = 1; raise exception 'FAIL: one instalment changed alone'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  set constraints all deferred;
end $$;

-- front desk and another business cannot set plans
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
do $$ declare inv uuid; begin
  reset role; select id into inv from public.invoices where total_cents = 5000; set local role authenticated;
  begin perform public.set_invoice_plan(inv, 3); raise exception 'FAIL: front desk set a plan'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1"}';
do $$ declare inv uuid; begin
  reset role; select id into inv from public.invoices where total_cents = 5000; set local role authenticated;
  begin perform public.set_invoice_plan(inv, 3); raise exception 'FAIL: another business set a plan'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (select count(*) from public.invoice_instalments) <> 0 then raise exception 'FAIL: another business reads plans'; end if;
end $$;
select 'PASS';
rollback;

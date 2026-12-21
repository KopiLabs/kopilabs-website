-- Part payments: an invoice can be paid in several payments (a deposit now, the rest later, or instalments). Only the business decides this; customers
-- never choose it. Each payment is still its own permanent row in invoice_payments. The invoice keeps a running total, paid_cents, which the database
-- checks against the ledger so the two can never disagree.
--   status stays unpaid / paid / void. An unpaid invoice with paid_cents > 0 is "partly paid" (the dashboard says so). It becomes paid when the
--   payments add up to the total; the invoice's paid date and method are then those of the last payment.
--   The receipt number is given at the first payment, as before; the receipt lists every payment received and the balance.
--   Package credits are given when the invoice is fully paid, and taken back (if unused) when a payment is undone.
-- New: record_payment (an amount) and reverse_payment (undo one payment). set_invoice_status keeps working: 'paid' pays the whole balance,
-- 'unpaid' undoes every payment, 'void' is only allowed when nothing has been paid.

alter table public.invoices add column paid_cents bigint not null default 0 check (paid_cents >= 0);
update public.invoices i set paid_cents = coalesce((select sum(p.amount_cents) from public.invoice_payments p where p.invoice_id = i.id and p.reversed_at is null), 0);
alter table public.invoices add constraint invoices_paid_within_total check (paid_cents <= total_cents);
alter table public.invoices add constraint invoices_paid_status check (status <> 'paid' or paid_cents = total_cents);
alter table public.invoices add constraint invoices_void_unpaid check (status <> 'void' or paid_cents = 0);

-- why a payment was undone, kept with the row for good: a mistake, refunded to the customer, a bounced cheque, or something else (with a note).
-- Undoing is the one way money leaves the records, so it is always explained, and a review of undone payments is easy (Payments page, CSV).
alter table public.invoice_payments add column reversed_reason text check (reversed_reason in ('mistake', 'refunded', 'bounced', 'other'));
alter table public.invoice_payments add column reversed_note text not null default '' check (length(reversed_note) <= 200);
alter table public.invoice_payments add constraint invoice_payments_reason_when_reversed check (reversed_at is null or reversed_reason is not null) not valid;
alter table public.invoice_payments add constraint invoice_payments_no_reason_when_live check (reversed_at is not null or (reversed_reason is null and reversed_note = ''));

-- an invoice that is not paid cannot hold its full total (unless the total is $0), so "paid" can never be undone by a stray edit of the status
alter table public.invoices add constraint invoices_open_has_balance check (status = 'paid' or total_cents = 0 or paid_cents < total_cents);

-- Records are kept: a payment row can never be deleted, not even by a script run as the table owner.
create function public._invoice_payments_keep() returns trigger language plpgsql as $$
begin
  if exists (select 1 from public.invoices i where i.id = old.invoice_id) then
    raise exception 'A recorded payment cannot be deleted' using hint = 'immutable';
  end if;
  return old;
end $$;
create trigger invoice_payments_keep before delete on public.invoice_payments for each row execute function public._invoice_payments_keep();
-- An invoice is never deleted, so the numbers stay in order and every one can be accounted for (void it instead). Removing a whole business still works.
create function public._invoice_keep() returns trigger language plpgsql as $$
begin
  if exists (select 1 from public.workspaces w where w.id = old.workspace_id) then
    raise exception 'An invoice cannot be deleted; void it instead' using hint = 'immutable';
  end if;
  return old;
end $$;
create trigger invoices_keep before delete on public.invoices for each row execute function public._invoice_keep();

-- an invoice may now have several live payments
drop index public.invoice_payments_one_active;

-- the invoice's running total must equal its live payments, always (checked when the transaction ends)
create function public._invoice_paid_matches() returns trigger language plpgsql as $$
declare inv uuid := coalesce((to_jsonb(new) ->> 'invoice_id')::uuid, (to_jsonb(new) ->> 'id')::uuid); -- a payment row names its invoice; an invoice row is its own
begin
  if (select i.paid_cents from public.invoices i where i.id = inv)
     is distinct from (select coalesce(sum(p.amount_cents), 0) from public.invoice_payments p where p.invoice_id = inv and p.reversed_at is null) then
    raise exception 'The invoice total paid does not match its payments' using hint = 'drift';
  end if;
  return null;
end $$;
create constraint trigger invoices_paid_matches after insert or update of paid_cents on public.invoices
  deferrable initially deferred for each row execute function public._invoice_paid_matches();
create constraint trigger invoice_payments_match_invoice after insert or update on public.invoice_payments
  deferrable initially deferred for each row execute function public._invoice_paid_matches();

-- record one payment. p_amount_cents null = the whole balance.
create function public.record_payment(p_invoice uuid, p_amount_cents bigint default null, p_method text default null, p_paid_on date default null,
                                      p_reference text default '', p_proofs jsonb default '[]')
returns void language plpgsql security definer set search_path = public as $$
declare r record; tz text; today date; n int; ref text := left(trim(coalesce(p_reference, '')), 101); pr jsonb := coalesce(p_proofs, '[]'); f jsonb;
        owed bigint; amt bigint; paid_day date; fully boolean; paid_now bigint;
begin
  select i.workspace_id, i.status, i.issued_on, i.receipt_seq, i.contact_id, i.total_cents, i.paid_cents into r from public.invoices i where i.id = p_invoice for update;
  if not found or not public.is_staff(r.workspace_id) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if r.status <> 'unpaid' then raise exception 'That change is not allowed' using hint = 'status'; end if;
  select coalesce(timezone, 'Asia/Singapore') into tz from public.workspaces where id = r.workspace_id for update;
  today := (now() at time zone tz)::date;
  owed := r.total_cents - r.paid_cents;
  amt := coalesce(p_amount_cents, owed);
  if amt < 0 or amt > owed or (amt = 0 and owed > 0) then raise exception 'The amount must be more than $0 and no more than the balance due' using hint = 'amount'; end if;
  if p_method is null or p_method not in ('paynow', 'cash', 'bank_transfer', 'card', 'cheque', 'other') then raise exception 'Choose how it was paid' using hint = 'method'; end if;
  paid_day := coalesce(p_paid_on, today);
  if paid_day > today or paid_day < r.issued_on then raise exception 'The payment date must be between the invoice date and today' using hint = 'paid_on'; end if;
  if length(ref) > 100 then raise exception 'The reference is too long' using hint = 'reference'; end if;
  if jsonb_typeof(pr) <> 'array' or jsonb_array_length(pr) > 5 then raise exception 'Attach up to 5 files' using hint = 'proof'; end if;
  for f in select * from jsonb_array_elements(pr) loop
    if jsonb_typeof(f) <> 'object' or coalesce(f->>'path', '') not like r.workspace_id::text || '/' || p_invoice::text || '/%' then raise exception 'That proof file does not belong to this invoice' using hint = 'proof'; end if;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('path', e->>'path', 'name', left(coalesce(e->>'name', 'proof'), 100))), '[]') into pr from jsonb_array_elements(pr) e;

  -- the same payment keyed in twice (two staff, two tabs, a double click): a reference already on a live payment of this invoice, or the same amount and
  -- method a moment ago, is refused so money received is never overstated
  if ref <> '' and exists (select 1 from public.invoice_payments x where x.invoice_id = p_invoice and x.reversed_at is null and x.method = p_method and lower(x.reference) = lower(ref)) then
    raise exception 'A payment with this reference is already recorded on this invoice' using hint = 'duplicate';
  end if;
  if exists (select 1 from public.invoice_payments x where x.invoice_id = p_invoice and x.reversed_at is null and x.method = p_method and x.amount_cents = amt and x.recorded_at > now() - interval '2 minutes') then
    raise exception 'This looks like a payment that was just recorded. Check the payment history first' using hint = 'duplicate';
  end if;

  n := r.receipt_seq;
  if n is null then select coalesce(max(receipt_seq), 0) + 1 into n from public.invoices where workspace_id = r.workspace_id; end if;
  paid_now := r.paid_cents + amt;
  fully := paid_now = r.total_cents;
  insert into public.invoice_payments(workspace_id, invoice_id, amount_cents, method, paid_on, recorded_by_email, reference, proofs)
  values (r.workspace_id, p_invoice, amt, p_method, paid_day, coalesce((select u.email from auth.users u where u.id = auth.uid()), ''), ref, pr);
  update public.invoices set paid_cents = paid_now, receipt_seq = n, receipt_number = 'REC-' || lpad(n::text, 4, '0'),
         status = case when fully then 'paid' else 'unpaid' end,
         paid_on = case when fully then paid_day end, payment_method = case when fully then p_method end
  where id = p_invoice;

  -- tell the team and, if they are in the chat, the customer. Fully paid: invoice_paid (once per invoice). A part payment: invoice_part_paid.
  insert into public.notifications(workspace_id, audience, kind, contact_id, payload)
  select i.workspace_id, a.audience, case when fully then 'invoice_paid' else 'invoice_part_paid' end, i.contact_id,
         jsonb_build_object('invoice_id', i.id, 'number', i.number, 'receipt_number', i.receipt_number, 'total_cents', i.total_cents, 'paid_on', paid_day,
                            'amount_cents', amt, 'paid_cents', i.paid_cents, 'balance_cents', i.total_cents - i.paid_cents,
                            'contact_id', i.contact_id, 'parent_name', i.customer_name,
                            'credits', case when fully then coalesce((select sum(ii.sessions * ii.quantity) from public.invoice_items ii where ii.invoice_id = i.id and ii.sessions is not null), 0) else 0 end)
  from public.invoices i cross join (values ('admin'), ('parent')) as a(audience)
  where i.id = p_invoice and (a.audience = 'admin' or i.contact_id is not null)
    and (not fully or not exists (select 1 from public.notifications x where x.workspace_id = i.workspace_id and x.kind = 'invoice_paid' and x.payload->>'invoice_id' = i.id::text));

  if fully and r.contact_id is not null then
    insert into public.customer_packages(workspace_id, contact_id, invoice_id, invoice_item_id, name, sessions_total)
    select r.workspace_id, r.contact_id, p_invoice, ii.id, left(ii.description, 200), ii.sessions * ii.quantity
    from public.invoice_items ii where ii.invoice_id = p_invoice and ii.package_id is not null and ii.sessions is not null
    on conflict (invoice_item_id) do nothing;
  end if;
end $$;
revoke execute on function public.record_payment(uuid, bigint, text, date, text, jsonb) from public, anon;
grant execute on function public.record_payment(uuid, bigint, text, date, text, jsonb) to authenticated, service_role;

-- undo one payment (a mistake). The row is kept, marked reversed with who and when. If the invoice was fully paid it goes back to unpaid, and the
-- package credits it gave are taken back unless some are already used.
create function public.reverse_payment(p_payment uuid, p_reason text, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare pr record; r record; note text := left(trim(coalesce(p_note, '')), 200);
begin
  select p.invoice_id, p.amount_cents, p.reversed_at into pr from public.invoice_payments p where p.id = p_payment;
  if not found then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  select i.workspace_id, i.status into r from public.invoices i where i.id = pr.invoice_id for update;
  if not public.is_staff(r.workspace_id) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if p_reason is null or p_reason not in ('mistake', 'refunded', 'bounced', 'other') then raise exception 'Say why the payment is being undone' using hint = 'reason'; end if;
  if p_reason = 'other' and length(note) < 3 then raise exception 'Add a short note explaining why' using hint = 'note'; end if;
  if pr.reversed_at is not null or r.status = 'void' then raise exception 'That change is not allowed' using hint = 'status'; end if;
  if r.status = 'paid' then
    if exists (select 1 from public.customer_packages where invoice_id = pr.invoice_id and sessions_used > 0) then
      raise exception 'Some lessons from this invoice are already used' using hint = 'used';
    end if;
    delete from public.customer_packages where invoice_id = pr.invoice_id;
  end if;
  update public.invoice_payments set reversed_at = now(), reversed_by = auth.uid(), reversed_by_email = coalesce((select u.email from auth.users u where u.id = auth.uid()), ''),
         reversed_reason = p_reason, reversed_note = note
  where id = p_payment;
  update public.invoices set paid_cents = paid_cents - pr.amount_cents, status = 'unpaid', paid_on = null, payment_method = null where id = pr.invoice_id;
end $$;
revoke execute on function public.reverse_payment(uuid, text, text) from public, anon;
grant execute on function public.reverse_payment(uuid, text, text) to authenticated, service_role;

-- same signature as before: 'paid' pays the whole balance, 'unpaid' undoes every payment, 'void' only when nothing has been paid
create or replace function public.set_invoice_status(p_invoice uuid, p_status text, p_method text default null, p_paid_on date default null,
                                                     p_reference text default '', p_proofs jsonb default '[]')
returns void language plpgsql security definer set search_path = public as $$
declare r record; pid uuid;
begin
  select i.workspace_id, i.status, i.paid_cents into r from public.invoices i where i.id = p_invoice for update;
  if not found or not public.is_staff(r.workspace_id) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if p_status = 'paid' then
    perform public.record_payment(p_invoice, null, p_method, p_paid_on, p_reference, p_proofs);
  elsif p_status = 'void' then
    if r.status <> 'unpaid' then raise exception 'That change is not allowed' using hint = 'status'; end if;
    if r.paid_cents > 0 then raise exception 'Undo the payments before voiding this invoice' using hint = 'has_payments'; end if;
    update public.invoices set status = 'void' where id = p_invoice;
  elsif p_status = 'unpaid' then
    if r.paid_cents = 0 then raise exception 'That change is not allowed' using hint = 'status'; end if;
    for pid in select id from public.invoice_payments where invoice_id = p_invoice and reversed_at is null order by recorded_at desc loop
      perform public.reverse_payment(pid, 'other', 'Invoice marked unpaid');
    end loop;
  else
    raise exception 'That change is not allowed' using hint = 'status';
  end if;
end $$;

-- the chat: what the customer owes now is the balance, not the total
drop function public.bot_my_invoices(uuid, uuid);
create function public.bot_my_invoices(p_workspace uuid, p_contact uuid)
returns table(id uuid, number text, status text, total_cents int, issued_on date, due_on date, paid_on date, receipt_number text, how_to_pay text, paynow_id text,
              paid_cents int, balance_cents int)
language sql stable security definer set search_path = public as $$
  select i.id, i.number, i.status, i.total_cents::int, i.issued_on, i.due_on, i.paid_on, i.receipt_number,
         coalesce(w.settings #>> '{invoice,paynow}', ''), coalesce(w.settings #>> '{invoice,paynow_id}', ''),
         i.paid_cents::int, (i.total_cents - i.paid_cents)::int
  from public.invoices i join public.workspaces w on w.id = i.workspace_id
  where i.workspace_id = p_workspace and i.contact_id = p_contact
    and (i.status = 'unpaid' or (i.status = 'paid' and i.paid_on >= (now() at time zone coalesce(w.timezone, 'Asia/Singapore'))::date - 30))
  order by i.status = 'paid', i.issued_on desc, i.seq desc;
$$;
revoke execute on function public.bot_my_invoices(uuid, uuid) from public, anon, authenticated;
grant execute on function public.bot_my_invoices(uuid, uuid) to service_role;

-- The chat (service key) reads the money tables through its own functions and never writes them directly: only the functions above change money,
-- after checking who is asking. This keeps a bug or a leaked key from rewriting invoices or payments.
revoke insert, update, delete, truncate on public.invoices, public.invoice_items, public.invoice_payments, public.customer_packages from service_role;

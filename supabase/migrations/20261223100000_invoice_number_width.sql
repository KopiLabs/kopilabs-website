-- Invoice and receipt numbers past 9,999. The number was padded to four digits with lpad, which also CUTS a longer text to four characters, so invoice 10000 was
-- numbered INV-1000, the same as invoice 1000 (and receipts the same). Found by stress testing with 11,000 invoices. Now four digits at least, and as many as needed:
-- INV-9999, INV-10000. Numbers already issued do not change (no business is near 10,000). Same functions as before, one expression changed.
-- Also: when two copies of the booking-invoice check ran at the same moment they could pick the same booking; the database already stopped a double invoice, but each
-- collision logged a warning. The check now looks again before it starts a booking.

CREATE OR REPLACE FUNCTION public._create_invoice_core(p_workspace uuid, p_contact uuid, p_items jsonb, p_due date, p_notes text, p_reference text, p_address text, p_discount_cents bigint, p_source text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare tz text; today date; c record; n int; inv uuid; it jsonb; i int := 0; sub bigint := 0; pk uuid; ses int;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'Add between 1 and 30 items' using hint = 'items';
  end if;
  select coalesce(timezone, 'Asia/Singapore') into tz from public.workspaces where id = p_workspace for update;
  today := (now() at time zone tz)::date;
  select name, coalesce(phone, '') as phone, coalesce(email, '') as email into c from public.contacts where id = p_contact and workspace_id = p_workspace;
  if not found then raise exception 'Customer not found' using hint = 'customer'; end if;
  if p_due is not null and p_due < today then raise exception 'The due date cannot be in the past' using hint = 'due'; end if;
  if coalesce(p_discount_cents, 0) < 0 then raise exception 'The discount cannot be negative' using hint = 'discount'; end if;
  select coalesce(max(seq), 0) + 1 into n from public.invoices where workspace_id = p_workspace;
  insert into public.invoices(workspace_id, contact_id, seq, number, customer_name, customer_phone, customer_email, customer_address, reference, issued_on, due_on, notes, source)
  values (p_workspace, p_contact, n, 'INV-' || lpad(n::text, greatest(4, length(n::text)), '0'), c.name, c.phone, left(c.email, 200), left(trim(coalesce(p_address, '')), 300), left(trim(coalesce(p_reference, '')), 100),
          today, p_due, left(trim(coalesce(p_notes, '')), 500), p_source)
  returning id into inv;
  for it in select * from jsonb_array_elements(p_items) loop
    i := i + 1;
    begin
      pk := nullif(it->>'package_id', '')::uuid;
      ses := null;
      if pk is not null then
        select sessions into ses from public.packages where id = pk and workspace_id = p_workspace;
        if not found then raise exception 'Package not found' using hint = 'items'; end if;
      end if;
      insert into public.invoice_items(invoice_id, workspace_id, sort, description, quantity, unit_price_cents, package_id, sessions)
      values (inv, p_workspace, i, trim(it->>'description'), (it->>'quantity')::int, (it->>'unit_price_cents')::int, pk, ses);
      sub := sub + (it->>'quantity')::int * (it->>'unit_price_cents')::int;
    exception when check_violation or invalid_text_representation or not_null_violation or numeric_value_out_of_range then
      raise exception 'Check the items: each needs a description, a quantity and a price' using hint = 'items';
    end;
  end loop;
  if coalesce(p_discount_cents, 0) > sub then raise exception 'The discount cannot be more than the items' using hint = 'discount'; end if;
  update public.invoices set subtotal_cents = sub, discount_cents = coalesce(p_discount_cents, 0), total_cents = sub - coalesce(p_discount_cents, 0) where id = inv;
  return inv;
end $function$;

CREATE OR REPLACE FUNCTION public.record_payment(p_invoice uuid, p_amount_cents bigint DEFAULT NULL::bigint, p_method text DEFAULT NULL::text, p_paid_on date DEFAULT NULL::date, p_reference text DEFAULT ''::text, p_proofs jsonb DEFAULT '[]'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  update public.invoices set paid_cents = paid_now, receipt_seq = n, receipt_number = 'REC-' || lpad(n::text, greatest(4, length(n::text)), '0'),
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
end $function$;

create or replace function public.make_booking_invoices(p_limit int default 100) returns int
language plpgsql security definer set search_path = public as $$
declare b record; inv uuid; tz text; today date; made int := 0; d date;
begin
  for b in
    select bk.id, bk.workspace_id, bk.parent_contact_id as contact, bk.student_name, bk.start_at, s.name as service, s.price_cents, w.timezone as tz
    from public.bookings bk
    join public.workspaces w on w.id = bk.workspace_id and (w.settings -> 'invoice' ->> 'auto_booking') = 'true'
    join public.services s on s.id = bk.service_id and s.price_cents > 0 and not s.is_trial
    where bk.status in ('confirmed', 'attended') and bk.parent_contact_id is not null and bk.start_at is not null
      and bk.created_at >= coalesce(nullif(w.settings -> 'invoice' ->> 'auto_booking_since', '')::timestamptz, 'infinity')
      and not exists (select 1 from public.booking_invoices x where x.booking_id = bk.id)
      and not exists (select 1 from public.customer_packages cp where cp.workspace_id = bk.workspace_id and cp.contact_id = bk.parent_contact_id and cp.sessions_used < cp.sessions_total)
    order by bk.created_at
    limit greatest(1, least(coalesce(p_limit, 100), 500))
    for update of bk skip locked
  loop
    -- another copy of this check may have made it since the list above was read (the list is a snapshot): skip it quietly
    if exists (select 1 from public.booking_invoices x where x.booking_id = b.id) then continue; end if;
    begin
      tz := coalesce(b.tz, 'Asia/Singapore');
      today := (now() at time zone tz)::date;
      d := greatest(today, (b.start_at at time zone tz)::date);
      inv := public._create_invoice_core(b.workspace_id, b.contact,
               jsonb_build_array(jsonb_build_object('description', left(b.service || ' for ' || b.student_name || ', ' || to_char(b.start_at at time zone tz, 'DD Mon YYYY'), 200),
                                                    'quantity', 1, 'unit_price_cents', b.price_cents)),
               d, '', '', '', 0, 'booking');
      insert into public.booking_invoices(booking_id, invoice_id, workspace_id) values (b.id, inv, b.workspace_id);
      made := made + 1;
    exception when others then
      raise warning 'booking invoice for % failed: %', b.id, sqlerrm; -- the sub-transaction undoes this booking only; the rest carry on
    end;
  end loop;

  update public.invoices i set status = 'void'
  from public.booking_invoices bi join public.bookings bk on bk.id = bi.booking_id
  where i.id = bi.invoice_id and bk.status = 'cancelled' and i.status = 'unpaid' and i.paid_cents = 0;
  return made;
end $$;

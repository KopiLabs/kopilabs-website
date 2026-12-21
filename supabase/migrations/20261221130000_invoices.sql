-- Invoices and receipts: owner and admin make an invoice for a customer, print or download it, and record the payment, which gives a
-- receipt. No GST (the business is not registered).
--   invoices       one per invoice, numbered INV-0001, INV-0002 ... per business; the customer's name, phone and email are copied onto it,
--                  so the record stays correct if the customer is edited, and is kept (as accounting records must be) if the customer is
--                  deleted. When it is paid it also gets a receipt number, REC-0001 ... (kept if a payment is undone, so numbers never repeat)
--   invoice_items  the lines on an invoice
-- Nobody writes these tables directly: create_invoice and set_invoice_status do it, after checking who is asking.
-- Money is in cents. Front desk and tutors cannot see invoices (the role page says front desk does not see money).
-- Nothing here touches what the bot or the booking page reads or writes.

create table public.invoices (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  contact_id    uuid references public.contacts(id) on delete set null,
  seq           int  not null check (seq > 0),
  number        text not null,
  customer_name text not null check (length(customer_name) between 1 and 200),
  customer_phone text not null default '',
  customer_email text not null default '' check (length(customer_email) <= 200),
  customer_address text not null default '' check (length(customer_address) <= 300),
  reference     text not null default '' check (length(reference) <= 100),
  issued_on     date not null,
  due_on        date,
  status        text not null default 'unpaid' check (status in ('unpaid', 'paid', 'void')),
  paid_on       date,
  payment_method text check (payment_method in ('paynow', 'cash', 'bank_transfer', 'card', 'cheque', 'other')),
  receipt_seq   int check (receipt_seq > 0),
  receipt_number text,
  notes         text not null default '' check (length(notes) <= 500),
  source        text not null default 'staff' check (source in ('staff', 'bot')), -- who made it: the team in the dashboard, or the customer asking in the chat
  subtotal_cents bigint not null default 0 check (subtotal_cents >= 0),
  discount_cents bigint not null default 0 check (discount_cents >= 0),
  total_cents   bigint not null default 0 check (total_cents >= 0),
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  unique (workspace_id, seq),
  unique (workspace_id, receipt_seq),
  check (discount_cents <= subtotal_cents),
  -- the Payments page is built from paid invoices, so a paid invoice always has its date and method, and an unpaid or void one has neither
  check ((status = 'paid') = (paid_on is not null and payment_method is not null)),
  check (status = 'paid' or (paid_on is null and payment_method is null)),
  check (due_on is null or due_on >= issued_on)
);
create index invoices_by_customer on public.invoices(workspace_id, contact_id);

create table public.invoice_items (
  id               uuid primary key default gen_random_uuid(),
  invoice_id       uuid not null references public.invoices(id) on delete cascade,
  workspace_id     uuid not null references public.workspaces(id) on delete cascade,
  sort             int  not null,
  description      text not null check (length(description) between 1 and 200),
  quantity         int  not null check (quantity between 1 and 9999),
  unit_price_cents int  not null check (unit_price_cents between 0 and 10000000)
);
create index invoice_items_by_invoice on public.invoice_items(invoice_id, sort);

alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
revoke all on public.invoices, public.invoice_items from public, anon, authenticated;
grant select on public.invoices, public.invoice_items to authenticated;
grant all on public.invoices, public.invoice_items to service_role;
create policy invoices_read on public.invoices for select using (public.is_staff(workspace_id));
create policy invoice_items_read on public.invoice_items for select using (public.is_staff(workspace_id));

-- The payment ledger. Every payment is its own permanent row on its invoice, so tracking is never lost: undoing a payment marks the row
-- reversed (who and when) instead of erasing it, and nothing here can be edited or deleted by anyone using the app. The invoice keeps its
-- current paid date and method for quick reading; this table is the history behind it, and the Payments page reads it.
create table public.invoice_payments (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces(id) on delete cascade,
  invoice_id     uuid not null references public.invoices(id) on delete cascade,
  amount_cents   bigint not null check (amount_cents >= 0),
  method         text not null check (method in ('paynow', 'cash', 'bank_transfer', 'card', 'cheque', 'other')),
  paid_on        date not null,
  recorded_at    timestamptz not null default now(),
  recorded_by    uuid default auth.uid() references auth.users(id) on delete set null,
  recorded_by_email text not null default '',
  reference      text not null default '' check (length(reference) <= 100), -- cash: the number on their own paper receipt; PayNow or bank: the transaction reference; cheque: the cheque number
  proofs         jsonb not null default '[]' check (jsonb_typeof(proofs) = 'array' and jsonb_array_length(proofs) <= 5), -- optional photos, slips or PDFs: [{"path": ..., "name": ...}], files in the private bucket 'payment-proofs' (first folder = business, second = invoice)
  reversed_at    timestamptz,
  reversed_by    uuid references auth.users(id) on delete set null,
  reversed_by_email text not null default '',
  check (reversed_at is not null or (reversed_by is null and reversed_by_email = ''))
);
create unique index invoice_payments_one_active on public.invoice_payments(invoice_id) where reversed_at is null; -- a paid invoice has exactly one live payment
create index invoice_payments_by_day on public.invoice_payments(workspace_id, paid_on desc);
alter table public.invoice_payments enable row level security;
revoke all on public.invoice_payments from public, anon, authenticated;
grant select on public.invoice_payments to authenticated;
grant all on public.invoice_payments to service_role;
create policy invoice_payments_read on public.invoice_payments for select using (public.is_staff(workspace_id));

-- the only change ever allowed on a payment row is reversing it, once
create function public._invoice_payments_guard() returns trigger language plpgsql as $$
begin
  if old.reversed_at is not null
     or (new.id, new.workspace_id, new.invoice_id, new.amount_cents, new.method, new.paid_on, new.recorded_at, new.recorded_by, new.recorded_by_email, new.reference, new.proofs)
        is distinct from (old.id, old.workspace_id, old.invoice_id, old.amount_cents, old.method, old.paid_on, old.recorded_at, old.recorded_by, old.recorded_by_email, old.reference, old.proofs) then
    raise exception 'A recorded payment cannot be changed' using hint = 'immutable';
  end if;
  return new;
end $$;
create trigger invoice_payments_guard before update on public.invoice_payments for each row execute function public._invoice_payments_guard();

-- p_items: [{"description": "...", "quantity": 4, "unit_price_cents": 5000}, ...]. The discount is one amount off the whole invoice.
create function public.create_invoice(p_workspace uuid, p_contact uuid, p_items jsonb, p_due date default null, p_notes text default '',
                                      p_reference text default '', p_address text default '', p_discount_cents bigint default 0)
returns uuid language plpgsql security definer set search_path = public as $$
declare tz text; today date; c record; n int; inv uuid; it jsonb; i int := 0; sub bigint := 0;
begin
  if not public.is_staff(p_workspace) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'Add between 1 and 30 items' using hint = 'items';
  end if;
  -- one invoice at a time per business, so numbers never repeat
  select coalesce(timezone, 'Asia/Singapore') into tz from public.workspaces where id = p_workspace for update;
  today := (now() at time zone tz)::date;
  select name, coalesce(phone, '') as phone, coalesce(email, '') as email into c from public.contacts where id = p_contact and workspace_id = p_workspace;
  if not found then raise exception 'Customer not found' using hint = 'customer'; end if;
  if p_due is not null and p_due < today then raise exception 'The due date cannot be in the past' using hint = 'due'; end if;
  if coalesce(p_discount_cents, 0) < 0 then raise exception 'The discount cannot be negative' using hint = 'discount'; end if;
  select coalesce(max(seq), 0) + 1 into n from public.invoices where workspace_id = p_workspace;
  insert into public.invoices(workspace_id, contact_id, seq, number, customer_name, customer_phone, customer_email, customer_address, reference, issued_on, due_on, notes)
  values (p_workspace, p_contact, n, 'INV-' || lpad(n::text, 4, '0'), c.name, c.phone, left(c.email, 200), left(trim(coalesce(p_address, '')), 300), left(trim(coalesce(p_reference, '')), 100),
          today, p_due, left(trim(coalesce(p_notes, '')), 500))
  returning id into inv;
  for it in select * from jsonb_array_elements(p_items) loop
    i := i + 1;
    begin
      insert into public.invoice_items(invoice_id, workspace_id, sort, description, quantity, unit_price_cents)
      values (inv, p_workspace, i, trim(it->>'description'), (it->>'quantity')::int, (it->>'unit_price_cents')::int);
      sub := sub + (it->>'quantity')::int * (it->>'unit_price_cents')::int;
    exception when check_violation or invalid_text_representation or not_null_violation or numeric_value_out_of_range then
      raise exception 'Check the items: each needs a description, a quantity and a price' using hint = 'items';
    end;
  end loop;
  if coalesce(p_discount_cents, 0) > sub then raise exception 'The discount cannot be more than the items' using hint = 'discount'; end if;
  update public.invoices set subtotal_cents = sub, discount_cents = coalesce(p_discount_cents, 0), total_cents = sub - coalesce(p_discount_cents, 0) where id = inv;
  return inv;
end $$;
revoke execute on function public.create_invoice(uuid, uuid, jsonb, date, text, text, text, bigint) from public, anon;
grant execute on function public.create_invoice(uuid, uuid, jsonb, date, text, text, text, bigint) to authenticated, service_role;

-- unpaid -> paid (with how it was paid, and the day) or void; paid -> unpaid (a mistake). Void is final: the number stays in the records.
-- The first payment gives the invoice its receipt number; undoing a payment keeps it, and paying again reuses it.
create function public.set_invoice_status(p_invoice uuid, p_status text, p_method text default null, p_paid_on date default null)
returns void language plpgsql security definer set search_path = public as $$
declare r record; tz text; today date; n int;
begin
  select i.workspace_id, i.status, i.issued_on, i.receipt_seq into r from public.invoices i where i.id = p_invoice for update;
  if not found or not public.is_staff(r.workspace_id) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if not ((r.status = 'unpaid' and p_status in ('paid', 'void')) or (r.status = 'paid' and p_status = 'unpaid')) then
    raise exception 'That change is not allowed' using hint = 'status';
  end if;
  select coalesce(timezone, 'Asia/Singapore') into tz from public.workspaces where id = r.workspace_id for update;
  today := (now() at time zone tz)::date;
  if p_status = 'paid' then
    if p_method is null or p_method not in ('paynow', 'cash', 'bank_transfer', 'card', 'cheque', 'other') then raise exception 'Choose how it was paid' using hint = 'method'; end if;
    if coalesce(p_paid_on, today) > today or coalesce(p_paid_on, today) < r.issued_on then raise exception 'The payment date must be between the invoice date and today' using hint = 'paid_on'; end if;
    n := r.receipt_seq;
    if n is null then select coalesce(max(receipt_seq), 0) + 1 into n from public.invoices where workspace_id = r.workspace_id; end if;
    update public.invoices set status = 'paid', paid_on = coalesce(p_paid_on, today), payment_method = p_method, receipt_seq = n, receipt_number = 'REC-' || lpad(n::text, 4, '0') where id = p_invoice;
  else
    update public.invoices set status = p_status, paid_on = null, payment_method = null where id = p_invoice;
  end if;
end $$;
revoke execute on function public.set_invoice_status(uuid, text, text, date) from public, anon;
grant execute on function public.set_invoice_status(uuid, text, text, date) to authenticated, service_role;

-- Proof of payment files: a private bucket, owner and admin only. The first folder in a file's path is the business id, so access follows the business.
-- A file that a payment points to can never be deleted (so the record stays complete); only an unused upload can be cleaned up.
create function public.is_staff_path(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when split_part(p, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then public.is_staff(split_part(p, '/', 1)::uuid) else false end
$$;
revoke execute on function public.is_staff_path(text) from public, anon;
grant execute on function public.is_staff_path(text) to authenticated, service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880, array['application/pdf', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;

create policy payment_proofs_read on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and public.is_staff_path(name));
create policy payment_proofs_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and public.is_staff_path(name));
create policy payment_proofs_remove_unused on storage.objects for delete to authenticated
  using (bucket_id = 'payment-proofs' and public.is_staff_path(name)
         and not exists (select 1 from public.invoice_payments p where p.proofs @> jsonb_build_array(jsonb_build_object('path', storage.objects.name))));

-- Prepaid lesson packages, built on invoices. Owner and admin set up packages ("10 lessons, $600") and add them to an invoice; when the
-- invoice is paid the customer gets the lessons as credits ("7 of 10 left"), and the team ticks a lesson off when it is used.
--   packages           what the business sells (name, number of lessons, price); hidden instead of deleted
--   customer_packages  the credits a customer holds, created when their invoice is paid; sessions_used counts what is gone
--   invoice_items      + package_id and sessions (copied from the package when the invoice is made)
-- Credits are counted by hand for now (use_package_session): nothing here reads or changes bookings, so the bot and the booking
-- functions are untouched. Taking a credit off automatically when a lesson is attended is a separate proposal for Darell.
-- Credits can be seen and ticked off by owner, admin and front desk (can_serve); packages and invoices stay owner and admin only.

create table public.packages (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name         text not null check (length(name) between 1 and 80),
  sessions     int  not null check (sessions between 1 and 200),
  price_cents  int  not null check (price_cents between 0 and 10000000),
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);
create unique index packages_name_once on public.packages(workspace_id, lower(name));
alter table public.packages enable row level security;
revoke all on public.packages from public, anon, authenticated;
grant select, insert, update on public.packages to authenticated;
grant all on public.packages to service_role;
create policy packages_read on public.packages for select using (public.is_staff(workspace_id));
create policy packages_write on public.packages for insert with check (public.is_staff(workspace_id));
create policy packages_edit on public.packages for update using (public.is_staff(workspace_id)) with check (public.is_staff(workspace_id));

alter table public.invoice_items
  add column package_id uuid references public.packages(id) on delete set null,
  add column sessions int check (sessions between 1 and 200);

create table public.customer_packages (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces(id) on delete cascade,
  contact_id      uuid not null references public.contacts(id) on delete cascade,
  invoice_id      uuid references public.invoices(id) on delete set null,
  invoice_item_id uuid unique references public.invoice_items(id) on delete set null,
  name            text not null check (length(name) between 1 and 200),
  sessions_total  int  not null check (sessions_total between 1 and 20000),
  sessions_used   int  not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (sessions_used between 0 and sessions_total)
);
create index customer_packages_by_customer on public.customer_packages(workspace_id, contact_id);
alter table public.customer_packages enable row level security;
revoke all on public.customer_packages from public, anon, authenticated;
grant select on public.customer_packages to authenticated;
grant all on public.customer_packages to service_role;
create policy customer_packages_read on public.customer_packages for select using (public.can_serve(workspace_id));

-- same as before, plus: a line may name a package (its number of lessons is copied onto the line)
create function public._create_invoice_core(p_workspace uuid, p_contact uuid, p_items jsonb, p_due date, p_notes text,
                                            p_reference text, p_address text, p_discount_cents bigint, p_source text)
returns uuid language plpgsql security definer set search_path = public as $$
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
  values (p_workspace, p_contact, n, 'INV-' || lpad(n::text, 4, '0'), c.name, c.phone, left(c.email, 200), left(trim(coalesce(p_address, '')), 300), left(trim(coalesce(p_reference, '')), 100),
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
end $$;
-- No grants: only other functions in this file and the bot's package request call it. It does not check who is asking, so it is never exposed.
revoke execute on function public._create_invoice_core(uuid, uuid, jsonb, date, text, text, text, bigint, text) from public, anon, authenticated;

-- the dashboard's entry point: owner and admin only
create or replace function public.create_invoice(p_workspace uuid, p_contact uuid, p_items jsonb, p_due date default null, p_notes text default '',
                                                 p_reference text default '', p_address text default '', p_discount_cents bigint default 0)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff(p_workspace) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  return public._create_invoice_core(p_workspace, p_contact, p_items, p_due, p_notes, p_reference, p_address, p_discount_cents, 'staff');
end $$;

-- same as before, plus: paying gives the customer their package credits; undoing a payment takes them back unless some are already used
-- same as before, plus: an optional reference and proof file are kept with the payment
drop function public.set_invoice_status(uuid, text, text, date);
create function public.set_invoice_status(p_invoice uuid, p_status text, p_method text default null, p_paid_on date default null,
                                          p_reference text default '', p_proofs jsonb default '[]')
returns void language plpgsql security definer set search_path = public as $$
declare r record; tz text; today date; n int; ref text := left(trim(coalesce(p_reference, '')), 101); pr jsonb := coalesce(p_proofs, '[]'); f jsonb;
begin
  select i.workspace_id, i.status, i.issued_on, i.receipt_seq, i.contact_id into r from public.invoices i where i.id = p_invoice for update;
  if not found or not public.is_staff(r.workspace_id) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if not ((r.status = 'unpaid' and p_status in ('paid', 'void')) or (r.status = 'paid' and p_status = 'unpaid')) then
    raise exception 'That change is not allowed' using hint = 'status';
  end if;
  select coalesce(timezone, 'Asia/Singapore') into tz from public.workspaces where id = r.workspace_id for update;
  today := (now() at time zone tz)::date;
  if p_status = 'paid' then
    if p_method is null or p_method not in ('paynow', 'cash', 'bank_transfer', 'card', 'cheque', 'other') then raise exception 'Choose how it was paid' using hint = 'method'; end if;
    if coalesce(p_paid_on, today) > today or coalesce(p_paid_on, today) < r.issued_on then raise exception 'The payment date must be between the invoice date and today' using hint = 'paid_on'; end if;
    if length(ref) > 100 then raise exception 'The reference is too long' using hint = 'reference'; end if;
    if jsonb_typeof(pr) <> 'array' or jsonb_array_length(pr) > 5 then raise exception 'Attach up to 5 files' using hint = 'proof'; end if;
    for f in select * from jsonb_array_elements(pr) loop
      if jsonb_typeof(f) <> 'object' or coalesce(f->>'path', '') not like r.workspace_id::text || '/' || p_invoice::text || '/%' then raise exception 'That proof file does not belong to this invoice' using hint = 'proof'; end if;
    end loop;
    select coalesce(jsonb_agg(jsonb_build_object('path', e->>'path', 'name', left(coalesce(e->>'name', 'proof'), 100))), '[]') into pr from jsonb_array_elements(pr) e;
    n := r.receipt_seq;
    if n is null then select coalesce(max(receipt_seq), 0) + 1 into n from public.invoices where workspace_id = r.workspace_id; end if;
    update public.invoices set status = 'paid', paid_on = coalesce(p_paid_on, today), payment_method = p_method, receipt_seq = n, receipt_number = 'REC-' || lpad(n::text, 4, '0') where id = p_invoice;
    -- the permanent record of this payment (who recorded it and when); see invoice_payments
    insert into public.invoice_payments(workspace_id, invoice_id, amount_cents, method, paid_on, recorded_by_email, reference, proofs)
    select i.workspace_id, i.id, i.total_cents, p_method, i.paid_on, coalesce((select u.email from auth.users u where u.id = auth.uid()), ''), ref, pr
    from public.invoices i where i.id = p_invoice;
    -- the first payment on an invoice tells the team and, if they are in the chat, the customer (picked up by the bot from the alert inbox)
    if r.receipt_seq is null then
      insert into public.notifications(workspace_id, audience, kind, contact_id, payload)
      select i.workspace_id, a.audience, 'invoice_paid', i.contact_id,
             jsonb_build_object('invoice_id', i.id, 'number', i.number, 'receipt_number', i.receipt_number, 'total_cents', i.total_cents, 'paid_on', i.paid_on,
                                'contact_id', i.contact_id, 'parent_name', i.customer_name,
                                'credits', coalesce((select sum(ii.sessions * ii.quantity) from public.invoice_items ii where ii.invoice_id = i.id and ii.sessions is not null), 0))
      from public.invoices i cross join (values ('admin'), ('parent')) as a(audience)
      where i.id = p_invoice and (a.audience = 'admin' or i.contact_id is not null);
    end if;
    if r.contact_id is not null then
      insert into public.customer_packages(workspace_id, contact_id, invoice_id, invoice_item_id, name, sessions_total)
      select r.workspace_id, r.contact_id, p_invoice, ii.id, left(ii.description, 200), ii.sessions * ii.quantity
      from public.invoice_items ii where ii.invoice_id = p_invoice and ii.package_id is not null and ii.sessions is not null
      on conflict (invoice_item_id) do nothing;
    end if;
  else
    if p_status = 'unpaid' and exists (select 1 from public.customer_packages where invoice_id = p_invoice and sessions_used > 0) then
      raise exception 'Some lessons from this invoice are already used' using hint = 'used';
    end if;
    delete from public.customer_packages where invoice_id = p_invoice;
    -- undoing a payment keeps its row, marked reversed with who and when, so the history is never lost
    update public.invoice_payments set reversed_at = now(), reversed_by = auth.uid(), reversed_by_email = coalesce((select u.email from auth.users u where u.id = auth.uid()), '')
    where invoice_id = p_invoice and reversed_at is null;
    update public.invoices set status = p_status, paid_on = null, payment_method = null where id = p_invoice;
  end if;
end $$;
revoke execute on function public.set_invoice_status(uuid, text, text, date, text, jsonb) from public, anon;
grant execute on function public.set_invoice_status(uuid, text, text, date, text, jsonb) to authenticated, service_role;

-- the team ticks a lesson off (p_delta = 1) or puts one back (-1); never below 0 or above the total
create function public.use_package_session(p_package uuid, p_delta int)
returns void language plpgsql security definer set search_path = public as $$
declare w uuid;
begin
  select workspace_id into w from public.customer_packages where id = p_package for update;
  if not found or not public.can_serve(w) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if p_delta not in (1, -1) then raise exception 'Use 1 or -1' using hint = 'delta'; end if;
  begin
    update public.customer_packages set sessions_used = sessions_used + p_delta, updated_at = now() where id = p_package;
  exception when check_violation then
    raise exception 'No lessons left to use' using hint = 'range';
  end;
end $$;
revoke execute on function public.use_package_session(uuid, int) from public, anon;
grant execute on function public.use_package_session(uuid, int) to authenticated, service_role;

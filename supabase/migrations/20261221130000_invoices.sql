-- Invoices: owner and admin make an invoice for a customer, print it, and mark it paid. No GST (the business is not registered).
--   invoices       one per invoice, numbered INV-0001, INV-0002 ... per business; the customer's name and phone are copied onto it, so the
--                  record stays correct if the customer is edited, and is kept (as accounting records must be) if the customer is deleted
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
  issued_on     date not null,
  due_on        date,
  status        text not null default 'unpaid' check (status in ('unpaid', 'paid', 'void')),
  paid_on       date,
  notes         text not null default '' check (length(notes) <= 500),
  total_cents   bigint not null default 0 check (total_cents >= 0),
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  unique (workspace_id, seq),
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

-- p_items: [{"description": "...", "quantity": 4, "unit_price_cents": 5000}, ...]
create function public.create_invoice(p_workspace uuid, p_contact uuid, p_items jsonb, p_due date default null, p_notes text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare tz text; today date; c record; n int; inv uuid; it jsonb; i int := 0; total bigint := 0;
begin
  if not public.is_staff(p_workspace) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'Add between 1 and 30 items' using hint = 'items';
  end if;
  -- one invoice at a time per business, so numbers never repeat
  select coalesce(timezone, 'Asia/Singapore') into tz from public.workspaces where id = p_workspace for update;
  today := (now() at time zone tz)::date;
  select name, coalesce(phone, '') as phone into c from public.contacts where id = p_contact and workspace_id = p_workspace;
  if not found then raise exception 'Customer not found' using hint = 'customer'; end if;
  if p_due is not null and p_due < today then raise exception 'The due date cannot be in the past' using hint = 'due'; end if;
  select coalesce(max(seq), 0) + 1 into n from public.invoices where workspace_id = p_workspace;
  insert into public.invoices(workspace_id, contact_id, seq, number, customer_name, customer_phone, issued_on, due_on, notes)
  values (p_workspace, p_contact, n, 'INV-' || lpad(n::text, 4, '0'), c.name, c.phone, today, p_due, left(trim(coalesce(p_notes, '')), 500))
  returning id into inv;
  for it in select * from jsonb_array_elements(p_items) loop
    i := i + 1;
    begin
      insert into public.invoice_items(invoice_id, workspace_id, sort, description, quantity, unit_price_cents)
      values (inv, p_workspace, i, trim(it->>'description'), (it->>'quantity')::int, (it->>'unit_price_cents')::int);
      total := total + (it->>'quantity')::int * (it->>'unit_price_cents')::int;
    exception when check_violation or invalid_text_representation or not_null_violation or numeric_value_out_of_range then
      raise exception 'Check the items: each needs a description, a quantity and a price' using hint = 'items';
    end;
  end loop;
  update public.invoices set total_cents = total where id = inv;
  return inv;
end $$;
revoke execute on function public.create_invoice(uuid, uuid, jsonb, date, text) from public, anon;
grant execute on function public.create_invoice(uuid, uuid, jsonb, date, text) to authenticated, service_role;

-- unpaid -> paid or void; paid -> unpaid (a mistake). Void is final: the number stays in the records.
create function public.set_invoice_status(p_invoice uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare r record; tz text;
begin
  select i.workspace_id, i.status into r from public.invoices i where i.id = p_invoice for update;
  if not found or not public.is_staff(r.workspace_id) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if not ((r.status = 'unpaid' and p_status in ('paid', 'void')) or (r.status = 'paid' and p_status = 'unpaid')) then
    raise exception 'That change is not allowed' using hint = 'status';
  end if;
  select coalesce(timezone, 'Asia/Singapore') into tz from public.workspaces where id = r.workspace_id;
  update public.invoices set status = p_status, paid_on = case when p_status = 'paid' then (now() at time zone tz)::date end where id = p_invoice;
end $$;
revoke execute on function public.set_invoice_status(uuid, text) from public, anon;
grant execute on function public.set_invoice_status(uuid, text) to authenticated, service_role;

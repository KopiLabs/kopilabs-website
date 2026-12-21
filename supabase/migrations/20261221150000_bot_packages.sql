-- Packages and invoices for the chat bot. Add only: four new functions and no change to any table or function the bot already uses.
-- Everything the customer does in the chat lands in the same place the team works from, so both sides always agree:
--   bot_request_package  makes an ordinary unpaid invoice (INV-0007, marked "Requested in the chat") that appears in the dashboard's Invoices list
--                        and alerts the admin chats (alert kind package_requested). Asking twice for the same package returns the first invoice.
--   bot_my_packages      the credits the dashboard shows on the customer's page, so "how many lessons do I have left?" has an answer
--   bot_list_packages    the packages the dashboard's Invoices > Packages tab sells
--   bot_my_invoices      what the customer owes (and recent payments), with the business's "how to pay" text
-- When the team records a payment, set_invoice_status raises an invoice_paid alert for the admin chats and for the customer's chat.
-- All of them are for service_role only and are scoped to p_workspace and the customer (p_contact), never another business's rows.

create function public.bot_list_packages(p_workspace uuid)
returns table(id uuid, name text, sessions int, price_cents int)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.sessions, p.price_cents from public.packages p where p.workspace_id = p_workspace and p.active order by p.name;
$$;

create function public.bot_my_packages(p_workspace uuid, p_contact uuid)
returns table(id uuid, name text, sessions_total int, sessions_used int, sessions_left int, bought_on date)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.sessions_total, c.sessions_used, c.sessions_total - c.sessions_used, c.created_at::date
  from public.customer_packages c
  where c.workspace_id = p_workspace and c.contact_id = p_contact and c.sessions_used < c.sessions_total
  order by c.created_at;
$$;

create function public.bot_my_invoices(p_workspace uuid, p_contact uuid)
returns table(id uuid, number text, status text, total_cents int, issued_on date, due_on date, paid_on date, receipt_number text, how_to_pay text, paynow_id text)
language sql stable security definer set search_path = public as $$
  select i.id, i.number, i.status, i.total_cents::int, i.issued_on, i.due_on, i.paid_on, i.receipt_number,
         coalesce(w.settings #>> '{invoice,paynow}', ''), coalesce(w.settings #>> '{invoice,paynow_id}', '')
  from public.invoices i join public.workspaces w on w.id = i.workspace_id
  where i.workspace_id = p_workspace and i.contact_id = p_contact
    and (i.status = 'unpaid' or (i.status = 'paid' and i.paid_on >= (now() at time zone coalesce(w.timezone, 'Asia/Singapore'))::date - 30))
  order by i.status = 'paid', i.issued_on desc, i.seq desc;
$$;

-- The customer asks to buy a package. Needs the same consent the bot already collects before it books.
create function public.bot_request_package(p_workspace uuid, p_contact uuid, p_package uuid)
returns table(invoice_id uuid, number text, total_cents int, due_on date, already_requested boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare c record; pk record; inv uuid; tz text; today date;
begin
  select ct.name, ct.phone, ct.consent_at into c from public.contacts ct where ct.id = p_contact and ct.workspace_id = p_workspace and ct.kind = 'parent' for update; -- one request at a time per customer, so a double tap cannot make two invoices
  if not found then raise exception 'Unknown contact' using hint = 'unknown_contact'; end if;
  if c.consent_at is null then raise exception 'Consent is required' using hint = 'consent_required'; end if;
  select pa.id, pa.name, pa.price_cents into pk from public.packages pa where pa.id = p_package and pa.workspace_id = p_workspace and pa.active;
  if not found then raise exception 'Package not found' using hint = 'unknown_package'; end if;

  -- the same request twice (a double tap, or asking again tomorrow) gives back the invoice that is still waiting, not a second one
  select i.id into inv from public.invoices i join public.invoice_items ii on ii.invoice_id = i.id
  where i.workspace_id = p_workspace and i.contact_id = p_contact and i.status = 'unpaid' and ii.package_id = pk.id order by i.seq desc limit 1;
  if inv is not null then
    return query select i.id, i.number, i.total_cents::int, i.due_on, true from public.invoices i where i.id = inv;
    return;
  end if;

  select coalesce(timezone, 'Asia/Singapore') into tz from public.workspaces where id = p_workspace;
  today := (now() at time zone tz)::date;
  inv := public._create_invoice_core(p_workspace, p_contact,
           jsonb_build_array(jsonb_build_object('description', pk.name, 'quantity', 1, 'unit_price_cents', pk.price_cents, 'package_id', pk.id)),
           today + 7, 'Requested in the chat.', '', '', 0, 'bot');
  insert into public.notifications(workspace_id, audience, kind, contact_id, payload)
  select i.workspace_id, 'admin', 'package_requested', i.contact_id,
         jsonb_build_object('invoice_id', i.id, 'number', i.number, 'total_cents', i.total_cents, 'package', pk.name, 'contact_id', i.contact_id,
                            'parent_name', i.customer_name, 'phone', c.phone)
  from public.invoices i where i.id = inv;
  return query select i.id, i.number, i.total_cents::int, i.due_on, false from public.invoices i where i.id = inv;
end $$;

revoke execute on function public.bot_list_packages(uuid), public.bot_my_packages(uuid, uuid), public.bot_my_invoices(uuid, uuid),
  public.bot_request_package(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.bot_list_packages(uuid), public.bot_my_packages(uuid, uuid), public.bot_my_invoices(uuid, uuid),
  public.bot_request_package(uuid, uuid, uuid) to service_role;

-- Monthly payment plans: the business can split an invoice into equal monthly instalments (for a big plan the customer pays over time). Only the business
-- sets this up, on the invoice, before the first payment; customers never choose it. The plan is only a schedule (amounts and due dates). Whether an
-- instalment is paid is worked out from the payments received, oldest instalment first, so it can never disagree with the payment ledger.
--   set_invoice_plan(invoice, months, first_due)  months 2 to 24 = split equally (the last instalment takes any cents left over); months 1 = no plan
--   the plan is locked once any payment exists; the instalments always add up to the invoice total
--   bot_my_invoices also says what is due next (next_due_cents, next_due_on); both are null when there is no plan

create table public.invoice_instalments (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  invoice_id   uuid not null references public.invoices(id) on delete cascade,
  seq          int  not null check (seq between 1 and 24),
  due_on       date not null,
  amount_cents bigint not null check (amount_cents > 0),
  unique (invoice_id, seq)
);
alter table public.invoice_instalments enable row level security;
revoke all on public.invoice_instalments from public, anon, authenticated;
grant select on public.invoice_instalments to authenticated;
grant select on public.invoice_instalments to service_role; -- read only: the plan is changed only by set_invoice_plan
revoke insert, update, delete, truncate on public.invoice_instalments from service_role;
create policy invoice_instalments_read on public.invoice_instalments for select using (public.is_staff(workspace_id));

-- the instalments always add up to the invoice total (checked when the transaction ends), and cannot be touched once a payment exists
create function public._invoice_plan_matches() returns trigger language plpgsql as $$
declare inv uuid := coalesce((to_jsonb(new) ->> 'invoice_id')::uuid, (to_jsonb(new) ->> 'id')::uuid); s bigint; n int; t bigint;
begin
  select coalesce(sum(amount_cents), 0), count(*) into s, n from public.invoice_instalments where invoice_id = inv;
  select total_cents into t from public.invoices where id = inv;
  if n > 0 and s is distinct from t then raise exception 'The payment plan does not add up to the invoice total' using hint = 'drift'; end if;
  return null;
end $$;
create constraint trigger invoice_instalments_match after insert or update on public.invoice_instalments
  deferrable initially deferred for each row execute function public._invoice_plan_matches();
create constraint trigger invoices_plan_match after update of total_cents on public.invoices
  deferrable initially deferred for each row execute function public._invoice_plan_matches();

create function public._invoice_plan_locked() returns trigger language plpgsql as $$
declare inv uuid := coalesce((to_jsonb(old) ->> 'invoice_id')::uuid, null);
begin
  if exists (select 1 from public.invoices i where i.id = inv) and exists (select 1 from public.invoice_payments p where p.invoice_id = inv) then
    raise exception 'The payment plan cannot be changed once a payment exists' using hint = 'plan_locked';
  end if;
  return coalesce(new, old);
end $$;
create trigger invoice_instalments_lock before update or delete on public.invoice_instalments for each row execute function public._invoice_plan_locked();

create function public.set_invoice_plan(p_invoice uuid, p_months int, p_first_due date default null)
returns void language plpgsql security definer set search_path = public as $$
declare r record; tz text; today date; first_due date; base bigint; k int;
begin
  select i.workspace_id, i.status, i.total_cents, i.paid_cents, i.issued_on into r from public.invoices i where i.id = p_invoice for update;
  if not found or not public.is_staff(r.workspace_id) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if r.status <> 'unpaid' then raise exception 'That change is not allowed' using hint = 'status'; end if;
  if r.paid_cents > 0 or exists (select 1 from public.invoice_payments where invoice_id = p_invoice) then raise exception 'The payment plan cannot be changed once a payment exists' using hint = 'plan_locked'; end if;
  if p_months is null or p_months < 1 or p_months > 24 then raise exception 'Choose between 2 and 24 monthly payments' using hint = 'months'; end if;
  delete from public.invoice_instalments where invoice_id = p_invoice;
  if p_months = 1 then return; end if;
  select coalesce(timezone, 'Asia/Singapore') into tz from public.workspaces where id = r.workspace_id;
  today := (now() at time zone tz)::date;
  first_due := coalesce(p_first_due, today);
  if first_due < r.issued_on then raise exception 'The first payment cannot be due before the invoice date' using hint = 'first_due'; end if;
  base := r.total_cents / p_months;
  if base < 1 then raise exception 'The total is too small to split that many ways' using hint = 'months'; end if;
  for k in 1..p_months loop
    insert into public.invoice_instalments(workspace_id, invoice_id, seq, due_on, amount_cents)
    values (r.workspace_id, p_invoice, k, first_due + ((k - 1) * interval '1 month'), case when k = p_months then r.total_cents - base * (p_months - 1) else base end);
  end loop;
  update public.invoices set due_on = first_due + ((p_months - 1) * interval '1 month') where id = p_invoice; -- the invoice is fully due on the last instalment's date
end $$;
revoke execute on function public.set_invoice_plan(uuid, int, date) from public, anon;
grant execute on function public.set_invoice_plan(uuid, int, date) to authenticated, service_role;

-- the chat: also what is due next. Instalments are paid oldest first, so what is due next is the first one the money received has not covered.
drop function public.bot_my_invoices(uuid, uuid);
create function public.bot_my_invoices(p_workspace uuid, p_contact uuid)
returns table(id uuid, number text, status text, total_cents int, issued_on date, due_on date, paid_on date, receipt_number text, how_to_pay text, paynow_id text,
              paid_cents int, balance_cents int, next_due_cents int, next_due_on date)
language sql stable security definer set search_path = public as $$
  select i.id, i.number, i.status, i.total_cents::int, i.issued_on, i.due_on, i.paid_on, i.receipt_number,
         coalesce(w.settings #>> '{invoice,paynow}', ''), coalesce(w.settings #>> '{invoice,paynow_id}', ''),
         i.paid_cents::int, (i.total_cents - i.paid_cents)::int, nx.amount::int, nx.due_on
  from public.invoices i join public.workspaces w on w.id = i.workspace_id
  left join lateral (
    select s.due_on, least(s.amount_cents, s.cum - i.paid_cents) as amount
    from (select q.due_on, q.amount_cents, q.seq, sum(q.amount_cents) over (order by q.seq) as cum from public.invoice_instalments q where q.invoice_id = i.id) s
    where i.status = 'unpaid' and s.cum > i.paid_cents order by s.seq limit 1
  ) nx on true
  where i.workspace_id = p_workspace and i.contact_id = p_contact
    and (i.status = 'unpaid' or (i.status = 'paid' and i.paid_on >= (now() at time zone coalesce(w.timezone, 'Asia/Singapore'))::date - 30))
  order by i.status = 'paid', i.issued_on desc, i.seq desc;
$$;
revoke execute on function public.bot_my_invoices(uuid, uuid) from public, anon, authenticated;
grant execute on function public.bot_my_invoices(uuid, uuid) to service_role;

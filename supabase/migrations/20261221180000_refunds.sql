-- Refunds: money given back to a customer. A refund is its own permanent entry on the invoice (amount, how it was sent, the day, why, who), never a change to the
-- payment it relates to, so what was received and what was returned are both always visible and add up: net received = paid - refunded.
--   record_refund(...)  owner/admin only. At most the net received so far. Can also take back the lessons the customer has not used yet (a package).
--   reverse_refund(...) for a refund entered by mistake: kept in the history, marked reversed with a note; lessons taken back by that refund are put back.
--   An invoice stays "paid" after a refund (the dashboard shows Refunded or Part refunded). Once net received is $0 it can be voided to close it.
--   A payment cannot be undone while that would leave less money received than has been refunded.
-- The ledger is checked every time: invoices.refunded_cents always equals the live refunds.

alter table public.invoices add column refunded_cents bigint not null default 0 check (refunded_cents >= 0);
alter table public.invoices add constraint invoices_refund_within_paid check (refunded_cents <= paid_cents);
-- an invoice can be voided once nothing is left received (nothing was paid, or all of it was refunded)
alter table public.invoices drop constraint invoices_void_unpaid;
alter table public.invoices add constraint invoices_void_net_zero check (status <> 'void' or paid_cents = refunded_cents);
alter table public.invoices drop constraint invoices_open_has_balance;
alter table public.invoices add constraint invoices_open_has_balance check (status in ('paid', 'void') or total_cents = 0 or paid_cents < total_cents);

create table public.invoice_refunds (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces(id) on delete cascade,
  invoice_id     uuid not null references public.invoices(id) on delete cascade,
  amount_cents   bigint not null check (amount_cents > 0),
  method         text not null check (method in ('paynow', 'cash', 'bank_transfer', 'card', 'cheque', 'other')),
  refunded_on    date not null,
  reason         text not null check (reason in ('cancelled', 'not_provided', 'overpaid', 'goodwill', 'other')),
  note           text not null default '' check (length(note) <= 200),
  reference      text not null default '' check (length(reference) <= 100),
  removed_credits boolean not null default false, -- the lessons this customer had not used were taken back with this refund
  recorded_at    timestamptz not null default now(),
  recorded_by    uuid default auth.uid() references auth.users(id) on delete set null,
  recorded_by_email text not null default '',
  reversed_at    timestamptz,
  reversed_by    uuid references auth.users(id) on delete set null,
  reversed_by_email text not null default '',
  reversed_note  text not null default '' check (length(reversed_note) <= 200),
  check (reversed_at is not null or (reversed_by is null and reversed_by_email = '' and reversed_note = ''))
);
create index invoice_refunds_by_invoice on public.invoice_refunds(invoice_id);
create index invoice_refunds_by_day on public.invoice_refunds(workspace_id, refunded_on desc);
alter table public.invoice_refunds enable row level security;
revoke all on public.invoice_refunds from public, anon, authenticated;
grant select on public.invoice_refunds to authenticated, service_role;
revoke insert, update, delete, truncate on public.invoice_refunds from service_role; -- like the other money tables: the chat reads, only the functions write
create policy invoice_refunds_read on public.invoice_refunds for select using (public.is_staff(workspace_id));

-- like payments: the only change a refund can ever have is being reversed, once; nothing is deleted
create function public._invoice_refunds_guard() returns trigger language plpgsql as $$
begin
  if old.reversed_at is not null
     or (new.id, new.workspace_id, new.invoice_id, new.amount_cents, new.method, new.refunded_on, new.reason, new.note, new.reference, new.removed_credits, new.recorded_at, new.recorded_by, new.recorded_by_email)
        is distinct from (old.id, old.workspace_id, old.invoice_id, old.amount_cents, old.method, old.refunded_on, old.reason, old.note, old.reference, old.removed_credits, old.recorded_at, old.recorded_by, old.recorded_by_email) then
    raise exception 'A recorded refund cannot be changed' using hint = 'immutable';
  end if;
  return new;
end $$;
create trigger invoice_refunds_guard before update on public.invoice_refunds for each row execute function public._invoice_refunds_guard();
create function public._invoice_refunds_keep() returns trigger language plpgsql as $$
begin
  if exists (select 1 from public.invoices i where i.id = old.invoice_id) then raise exception 'A recorded refund cannot be deleted' using hint = 'immutable'; end if;
  return old;
end $$;
create trigger invoice_refunds_keep before delete on public.invoice_refunds for each row execute function public._invoice_refunds_keep();

-- the invoice's refunded total always equals its live refunds (checked when the transaction ends)
create function public._invoice_refunded_matches() returns trigger language plpgsql as $$
declare inv uuid := coalesce((to_jsonb(new) ->> 'invoice_id')::uuid, (to_jsonb(new) ->> 'id')::uuid);
begin
  if (select i.refunded_cents from public.invoices i where i.id = inv)
     is distinct from (select coalesce(sum(r.amount_cents), 0) from public.invoice_refunds r where r.invoice_id = inv and r.reversed_at is null) then
    raise exception 'The invoice total refunded does not match its refunds' using hint = 'drift';
  end if;
  return null;
end $$;
create constraint trigger invoices_refunded_matches after insert or update of refunded_cents on public.invoices
  deferrable initially deferred for each row execute function public._invoice_refunded_matches();
create constraint trigger invoice_refunds_match_invoice after insert or update on public.invoice_refunds
  deferrable initially deferred for each row execute function public._invoice_refunded_matches();

create function public.record_refund(p_invoice uuid, p_amount_cents bigint, p_method text, p_refunded_on date default null, p_reason text default null,
                                     p_note text default '', p_reference text default '', p_remove_credits boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare r record; tz text; today date; day date; v_note text := left(trim(coalesce(p_note, '')), 201); v_ref text := left(trim(coalesce(p_reference, '')), 101); took boolean := false;
begin
  select i.workspace_id, i.status, i.issued_on, i.paid_cents, i.refunded_cents into r from public.invoices i where i.id = p_invoice for update;
  if not found or not public.is_staff(r.workspace_id) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if r.status = 'void' or r.paid_cents - r.refunded_cents <= 0 then raise exception 'There is no money received to refund on this invoice' using hint = 'refund_none'; end if;
  select coalesce(timezone, 'Asia/Singapore') into tz from public.workspaces where id = r.workspace_id;
  today := (now() at time zone tz)::date;
  day := coalesce(p_refunded_on, today);
  if p_amount_cents is null or p_amount_cents <= 0 or p_amount_cents > r.paid_cents - r.refunded_cents then raise exception 'The refund must be more than $0 and no more than the money received' using hint = 'refund_amount'; end if;
  if p_method is null or p_method not in ('paynow', 'cash', 'bank_transfer', 'card', 'cheque', 'other') then raise exception 'Choose how it was refunded' using hint = 'method'; end if;
  if day > today or day < r.issued_on then raise exception 'The refund date must be between the invoice date and today' using hint = 'paid_on'; end if;
  if p_reason is null or p_reason not in ('cancelled', 'not_provided', 'overpaid', 'goodwill', 'other') then raise exception 'Say why the refund is being made' using hint = 'refund_reason'; end if;
  if length(v_note) > 200 or length(v_ref) > 100 then raise exception 'The note or reference is too long' using hint = 'reference'; end if;
  if p_reason = 'other' and length(v_note) < 3 then raise exception 'Add a short note explaining why' using hint = 'note'; end if;
  if exists (select 1 from public.invoice_refunds x where x.invoice_id = p_invoice and x.reversed_at is null and x.method = p_method and x.amount_cents = p_amount_cents and x.recorded_at > now() - interval '2 minutes') then
    raise exception 'This looks like a refund that was just recorded. Check the history first' using hint = 'duplicate';
  end if;
  -- take back the lessons the customer has not used (a package); lessons already used stay used
  if p_remove_credits and exists (select 1 from public.customer_packages where invoice_id = p_invoice) then
    took := true;
    delete from public.customer_packages where invoice_id = p_invoice and sessions_used = 0;
    update public.customer_packages set sessions_total = sessions_used, updated_at = now() where invoice_id = p_invoice and sessions_total > sessions_used;
  end if;
  insert into public.invoice_refunds(workspace_id, invoice_id, amount_cents, method, refunded_on, reason, note, reference, removed_credits, recorded_by_email)
  values (r.workspace_id, p_invoice, p_amount_cents, p_method, day, p_reason, v_note, v_ref, took, coalesce((select u.email from auth.users u where u.id = auth.uid()), ''));
  update public.invoices set refunded_cents = refunded_cents + p_amount_cents where id = p_invoice;
end $$;
revoke execute on function public.record_refund(uuid, bigint, text, date, text, text, text, boolean) from public, anon;
grant execute on function public.record_refund(uuid, bigint, text, date, text, text, text, boolean) to authenticated, service_role;

create function public.reverse_refund(p_refund uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare f record; r record; v_note text := left(trim(coalesce(p_note, '')), 200);
begin
  select x.invoice_id, x.amount_cents, x.reversed_at, x.removed_credits into f from public.invoice_refunds x where x.id = p_refund;
  if not found then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  select i.workspace_id, i.status, i.contact_id into r from public.invoices i where i.id = f.invoice_id for update;
  if not public.is_staff(r.workspace_id) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if length(v_note) < 3 then raise exception 'Add a short note explaining why' using hint = 'note'; end if;
  if f.reversed_at is not null or r.status = 'void' then raise exception 'That change is not allowed' using hint = 'status'; end if;
  update public.invoice_refunds set reversed_at = now(), reversed_by = auth.uid(), reversed_by_email = coalesce((select u.email from auth.users u where u.id = auth.uid()), ''), reversed_note = v_note where id = p_refund;
  update public.invoices set refunded_cents = refunded_cents - f.amount_cents where id = f.invoice_id;
  -- lessons this refund took back are put back (unless another live refund also took them back)
  if f.removed_credits and r.status = 'paid' and r.contact_id is not null
     and not exists (select 1 from public.invoice_refunds y where y.invoice_id = f.invoice_id and y.reversed_at is null and y.removed_credits) then
    insert into public.customer_packages(workspace_id, contact_id, invoice_id, invoice_item_id, name, sessions_total)
    select r.workspace_id, r.contact_id, f.invoice_id, ii.id, left(ii.description, 200), ii.sessions * ii.quantity
    from public.invoice_items ii where ii.invoice_id = f.invoice_id and ii.package_id is not null and ii.sessions is not null
    on conflict (invoice_item_id) do update set sessions_total = excluded.sessions_total, updated_at = now();
  end if;
end $$;
revoke execute on function public.reverse_refund(uuid, text) from public, anon;
grant execute on function public.reverse_refund(uuid, text) to authenticated, service_role;

-- undoing a payment is refused while that would leave less money received than has been refunded
create or replace function public.reverse_payment(p_payment uuid, p_reason text, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare pr record; r record; note text := left(trim(coalesce(p_note, '')), 200);
begin
  select p.invoice_id, p.amount_cents, p.reversed_at into pr from public.invoice_payments p where p.id = p_payment;
  if not found then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  select i.workspace_id, i.status, i.paid_cents, i.refunded_cents into r from public.invoices i where i.id = pr.invoice_id for update;
  if not public.is_staff(r.workspace_id) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if p_reason is null or p_reason not in ('mistake', 'refunded', 'bounced', 'other') then raise exception 'Say why the payment is being undone' using hint = 'reason'; end if;
  if p_reason = 'other' and length(note) < 3 then raise exception 'Add a short note explaining why' using hint = 'note'; end if;
  if pr.reversed_at is not null or r.status = 'void' then raise exception 'That change is not allowed' using hint = 'status'; end if;
  if r.paid_cents - pr.amount_cents < r.refunded_cents then raise exception 'Part of this money has been refunded. Undo the refund first' using hint = 'refunded'; end if;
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

-- 'void' now also closes an invoice whose money was all refunded; any lessons left on it are taken back (refused if some were used)
create or replace function public.set_invoice_status(p_invoice uuid, p_status text, p_method text default null, p_paid_on date default null,
                                                     p_reference text default '', p_proofs jsonb default '[]')
returns void language plpgsql security definer set search_path = public as $$
declare r record; pid uuid;
begin
  select i.workspace_id, i.status, i.paid_cents, i.refunded_cents into r from public.invoices i where i.id = p_invoice for update;
  if not found or not public.is_staff(r.workspace_id) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if p_status = 'paid' then
    perform public.record_payment(p_invoice, null, p_method, p_paid_on, p_reference, p_proofs);
  elsif p_status = 'void' then
    if r.status not in ('unpaid', 'paid') then raise exception 'That change is not allowed' using hint = 'status'; end if;
    if r.paid_cents <> r.refunded_cents then raise exception 'Undo or refund the payments before voiding this invoice' using hint = 'has_payments'; end if;
    if exists (select 1 from public.customer_packages where invoice_id = p_invoice and sessions_used > 0) then raise exception 'Some lessons from this invoice are already used' using hint = 'used'; end if;
    delete from public.customer_packages where invoice_id = p_invoice;
    update public.invoices set status = 'void', paid_on = null, payment_method = null where id = p_invoice;
  elsif p_status = 'unpaid' then
    if r.paid_cents = 0 then raise exception 'That change is not allowed' using hint = 'status'; end if;
    for pid in select id from public.invoice_payments where invoice_id = p_invoice and reversed_at is null order by recorded_at desc loop
      perform public.reverse_payment(pid, 'other', 'Invoice marked unpaid');
    end loop;
  else
    raise exception 'That change is not allowed' using hint = 'status';
  end if;
end $$;

-- the chat also learns how much was given back
drop function public.bot_my_invoices(uuid, uuid);
create function public.bot_my_invoices(p_workspace uuid, p_contact uuid)
returns table(id uuid, number text, status text, total_cents int, issued_on date, due_on date, paid_on date, receipt_number text, how_to_pay text, paynow_id text,
              paid_cents int, balance_cents int, next_due_cents int, next_due_on date, refunded_cents int)
language sql stable security definer set search_path = public as $$
  select i.id, i.number, i.status, i.total_cents::int, i.issued_on, i.due_on, i.paid_on, i.receipt_number,
         coalesce(w.settings #>> '{invoice,paynow}', ''), coalesce(w.settings #>> '{invoice,paynow_id}', ''),
         i.paid_cents::int, (i.total_cents - i.paid_cents)::int, nx.amount::int, nx.due_on, i.refunded_cents::int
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

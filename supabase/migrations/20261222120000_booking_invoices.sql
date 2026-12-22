-- Invoices made from bookings, by a scheduled check (every 5 minutes), as agreed in issue #30. book_service and the other booking functions are not changed.
-- Off unless the business turns on "Create an invoice for each booking automatically" (workspaces.settings -> invoice -> auto_booking), and only for bookings made
-- after it was turned on (auto_booking_since), so turning it on never bills old bookings. A booking gets an invoice when its customer is known, its service has a
-- price and is not a free trial, and the customer does not hold unused package lessons (they have already paid). It is voided again if the booking is
-- cancelled before anything was paid; a paid one is left for the team to refund. The invoice then follows the normal rules: its private link, and automatic
-- sending when that is on. Add only, except that invoices.source also allows 'booking'.

alter table public.invoices drop constraint invoices_source_check;
alter table public.invoices add constraint invoices_source_check check (source in ('staff', 'bot', 'booking'));

create table public.booking_invoices (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  invoice_id uuid not null unique references public.invoices(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.booking_invoices enable row level security;
create policy booking_invoices_read on public.booking_invoices for select using (public.is_staff(workspace_id));
revoke all on public.booking_invoices from anon, authenticated;
grant select on public.booking_invoices to authenticated, service_role;
revoke insert, update, delete, truncate on public.booking_invoices from service_role; -- written only by the function below

-- One run: invoice the bookings that need one, then void the invoices of cancelled bookings. Returns how many invoices were made.
create function public.make_booking_invoices(p_limit int default 100) returns int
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

revoke execute on function public.make_booking_invoices(int) from public, anon, authenticated;
grant execute on function public.make_booking_invoices(int) to service_role;

select cron.schedule('kopi-booking-invoices', '*/5 * * * *', $cron$select public.make_booking_invoices()$cron$);

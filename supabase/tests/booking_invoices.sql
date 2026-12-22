-- Invoices from bookings: nothing while the setting is off (the default); with it on, only bookings made after it was turned on, only for a known customer and a
-- priced, non-trial service, not for a customer with unused package lessons; once per booking however often the check runs; the invoice has its link and (with
-- automatic sending on) is queued for the chat; a cancelled booking voids an unpaid invoice but never a paid one; nobody but the scheduled check can run it.
-- Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid'), ('00000000-0000-0000-0000-0000000000a2', 'front-a@test.invalid');
insert into public.workspaces(id, name) values ('10000000-0000-0000-0000-00000000000a', 'A');
insert into public.members(workspace_id, user_id, role) values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'), ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'front_desk');
insert into public.channels(id, workspace_id, type, external_id, status) values ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 'telegram', '1001', 'active');
insert into public.chat_links(workspace_id, channel_id, chat_id, role) values ('10000000-0000-0000-0000-00000000000a', '40000000-0000-0000-0000-000000000001', '555', 'parent');
insert into public.contacts(id, workspace_id, kind, name, channel, chat_id) values
  ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mdm Tan', 'telegram', '555'),
  ('30000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mr Lim (has lessons left)', null, null);
insert into public.services(id, workspace_id, name, duration_min, price_cents, is_trial) values
  ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', '60-minute lesson', 60, 6000, false),
  ('50000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-00000000000a', 'Trial class', 60, 0, true),
  ('50000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-00000000000a', 'Free chat', 30, 0, false);
insert into public.providers(id, workspace_id, name) values ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'PA');
insert into public.customer_packages(workspace_id, contact_id, name, sessions_total, sessions_used) values ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000b', '10 lessons', 10, 2);

-- bookings: b1 priced lesson for Mdm Tan; b2 trial; b3 free service; b4 no customer; b5 customer with lessons left; b6 made before the setting was on
create function pg_temp.bk(id text, svc text, parent text, made interval, hour int) returns void language sql as $f$
  insert into public.bookings(id, workspace_id, provider_id, service_id, parent_contact_id, student_name, start_at, end_at, created_at, status)
  values (('60000000-0000-0000-0000-00000000000' || id)::uuid, '10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000a',
          ('50000000-0000-0000-0000-00000000000' || svc)::uuid, nullif(parent, '')::uuid, 'Ryan', date_trunc('day', now()) + interval '3 days' + make_interval(hours => hour), date_trunc('day', now()) + interval '3 days' + make_interval(hours => hour + 1), now() - made, 'confirmed') $f$;
select pg_temp.bk('1', '1', '30000000-0000-0000-0000-00000000000a', interval '1 hour', 9);
select pg_temp.bk('2', '2', '30000000-0000-0000-0000-00000000000a', interval '1 hour', 10);
select pg_temp.bk('3', '3', '30000000-0000-0000-0000-00000000000a', interval '1 hour', 11);
select pg_temp.bk('4', '1', '', interval '1 hour', 12);
select pg_temp.bk('5', '1', '30000000-0000-0000-0000-00000000000b', interval '1 hour', 13);
select pg_temp.bk('6', '1', '30000000-0000-0000-0000-00000000000a', interval '3 days', 14);

do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; b1 uuid := '60000000-0000-0000-0000-000000000001'; b6 uuid := '60000000-0000-0000-0000-000000000006'; inv uuid; r record;
begin
  set local role service_role;
  -- off by default
  if public.make_booking_invoices() <> 0 then raise exception 'FAIL: made an invoice with the setting off'; end if;
  reset role;
  update public.workspaces set settings = jsonb_build_object('invoice', jsonb_build_object('auto_booking', true, 'auto_booking_since', (now() - interval '1 day')::text)) where id = w;
  set local role service_role;
  if public.make_booking_invoices() <> 1 then raise exception 'FAIL: expected one invoice (priced lesson, known customer)'; end if;
  if public.make_booking_invoices() <> 0 then raise exception 'FAIL: the check made a second invoice for the same booking'; end if;
  reset role;

  select i.* into r from public.invoices i join public.booking_invoices bi on bi.invoice_id = i.id where bi.booking_id = b1;
  if r.id is null or r.source <> 'booking' or r.status <> 'unpaid' or r.total_cents <> 6000 or r.contact_id <> '30000000-0000-0000-0000-00000000000a' then raise exception 'FAIL: invoice %', r; end if;
  if (select description from public.invoice_items where invoice_id = r.id) not like '60-minute lesson for Ryan, %' then raise exception 'FAIL: item text'; end if;
  if (select count(*) from public.invoice_links where invoice_id = r.id and revoked_at is null) <> 1 then raise exception 'FAIL: no link'; end if;
  if r.due_on < current_date then raise exception 'FAIL: due date in the past'; end if;
  if (select count(*) from public.booking_invoices) <> 1 then raise exception 'FAIL: wrong bookings were invoiced'; end if;
  inv := r.id;

  -- cancelling before payment voids it, and its link; a paid one is left alone
  update public.bookings set status = 'cancelled' where id = b1;
  set local role service_role;
  perform public.make_booking_invoices();
  reset role;
  if (select status from public.invoices where id = inv) <> 'void' or (select revoked_reason from public.invoice_links where invoice_id = inv) <> 'voided' then raise exception 'FAIL: cancelled booking left an open invoice'; end if;

  update public.bookings set created_at = now() where id = b6;  -- now after the setting was turned on
  update public.workspaces set settings = jsonb_set(settings, '{invoice,auto_send}', 'true') where id = w;  -- and automatic sending is on too
  set local role service_role;
  if public.make_booking_invoices() <> 1 then raise exception 'FAIL: expected an invoice for the newer booking'; end if;
  reset role;
  select bi.invoice_id into inv from public.booking_invoices bi where bi.booking_id = b6;
  if (select count(*) from public.invoice_sends where invoice_id = inv) <> 1 then raise exception 'FAIL: the booking invoice was not queued for the chat'; end if;

  -- a paid invoice is never voided by a cancellation
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
  perform public.set_invoice_status(inv, 'paid', 'cash');
  if (select count(*) from public.booking_invoices) <> 2 then raise exception 'FAIL: owner cannot read booking invoices'; end if;
  begin perform public.make_booking_invoices(); raise exception 'FAIL: staff ran the scheduled check'; exception when insufficient_privilege then null; end;
  set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
  if (select count(*) from public.booking_invoices) <> 0 then raise exception 'FAIL: front desk reads booking invoices'; end if;
  reset role;
  update public.bookings set status = 'cancelled' where id = b6;
  set local role service_role;
  perform public.make_booking_invoices();
  begin insert into public.booking_invoices(booking_id, invoice_id, workspace_id) values (b6, inv, w); raise exception 'FAIL: service role wrote booking invoices'; exception when insufficient_privilege then null; end;
  reset role;
  if (select status from public.invoices where id = inv) <> 'paid' then raise exception 'FAIL: a cancelled booking voided a paid invoice'; end if;
  set local role anon;
  begin perform public.make_booking_invoices(); raise exception 'FAIL: a visitor ran the scheduled check'; exception when insufficient_privilege then null; end;
  reset role;
end $$;
select 'PASS';
rollback;

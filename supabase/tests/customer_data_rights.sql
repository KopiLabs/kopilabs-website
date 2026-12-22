-- export_customer_data / erase_customer: owner or admin of that business only; the export lists everything held about one customer
-- (and their children), the erase removes the record, their children and every copy of name, phone and chat id, switches off their
-- invoice links, keeps invoices and past bookings, refuses while a lesson is coming up, and never touches another customer or business.
-- Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid'), ('00000000-0000-0000-0000-0000000000a2', 'tutor-a@test.invalid'),
                                         ('00000000-0000-0000-0000-0000000000b1', 'owner-b@test.invalid');
insert into public.workspaces(id, name) values ('10000000-0000-0000-0000-00000000000a', 'A'), ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.members(workspace_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'provider'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.channels(id, workspace_id, type, external_id, webhook_secret, status)
  values ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'telegram', 'bot-a', 'x', 'active');

-- Mdm Tan (customer to erase) with a child, a second customer who must be left alone, and a customer in business B
insert into public.contacts(id, workspace_id, kind, name, phone, email, channel, chat_id, notes, custom) values
  ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mdm Tan', '91110001', 'tan@example.test', 'telegram', 'chat-tan', 'likes mornings', '{"x":1}'),
  ('30000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-00000000000a', 'student', 'Tan Junior', null, null, null, null, null, '{}'),
  ('30000000-0000-0000-0000-00000000000d', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mr Lim', '91110002', 'lim@example.test', 'telegram', 'chat-lim', 'keep me', '{}'),
  ('30000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 'parent', 'Mdm Wong', '91110003', null, null, null, null, '{}');
update public.contacts set parent_id = '30000000-0000-0000-0000-00000000000a' where id = '30000000-0000-0000-0000-0000000000c1';

insert into public.messages(workspace_id, contact_id, direction, body) values
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', 'in', 'hello'),
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000d', 'in', 'keep');
insert into public.consent_records(workspace_id, contact_id, version, channel, text_hash) values
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', 'v1', 'telegram', 'h');
insert into public.contact_files(workspace_id, contact_id, path, name, size_bytes, content_type) values
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', 'a/tan/doc.pdf', 'doc.pdf', 10, 'application/pdf');
insert into public.leads(id, workspace_id, parent_name, student_name, phone, stage, source, contact_id, notes)
  values ('40000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'Mdm Tan', 'Junior', '91110001', 'new', 'bot', '30000000-0000-0000-0000-00000000000a', 'call back');
insert into public.chat_links(channel_id, chat_id, workspace_id, role, is_current, last_used_at)
  values ('20000000-0000-0000-0000-00000000000a', 'chat-tan', '10000000-0000-0000-0000-00000000000a', 'parent', true, now()),
         ('20000000-0000-0000-0000-00000000000a', 'chat-lim', '10000000-0000-0000-0000-00000000000a', 'parent', true, now());
insert into public.bot_sessions(workspace_id, key, channel, chat_id, role, contact_id, name, phone)
  values ('10000000-0000-0000-0000-00000000000a', 'k-tan', 'telegram', 'chat-tan', 'parent', '30000000-0000-0000-0000-00000000000a', 'Mdm Tan', '91110001'),
         ('10000000-0000-0000-0000-00000000000a', 'k-lim', 'telegram', 'chat-lim', 'parent', '30000000-0000-0000-0000-00000000000d', 'Mr Lim', '91110002');
-- a past booking (kept, name removed) and a future one for Mr Lim (untouched)
insert into public.bookings(id, workspace_id, parent_contact_id, student_contact_id, student_name, level, mode, status, source, start_at, end_at, exclusive, bot_key)
  values ('50000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000c1', 'Tan Junior', 'P5', 'centre', 'attended', 'crm', now() - interval '3 days', now() - interval '3 days' + interval '1 hour', false, 'telegram:chat-tan'),
         ('50000000-0000-0000-0000-00000000000d', '10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000d', null, 'Lim Kid', 'P3', 'centre', 'confirmed', 'crm', now() + interval '2 days', now() + interval '2 days' + interval '1 hour', false, null);

create temp table t(k text primary key, v text);
grant all on t to authenticated, service_role, anon;

-- the owner makes an invoice for Mdm Tan and pays it
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare inv uuid;
begin
  inv := public.create_invoice('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', '[{"description":"x","quantity":1,"unit_price_cents":10000}]');
  insert into t values ('inv', inv::text), ('link', public.get_invoice_link(inv));
  perform public.record_payment(inv, null, 'cash');
end $$;

-- EXPORT: owner sees everything about Mdm Tan and her child, nothing about Mr Lim or business B
do $$
declare x jsonb := public.export_customer_data('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a');
begin
  if jsonb_array_length(x->'customers') <> 2 then raise exception 'FAIL: export customers (expected parent and child): %', x->'customers'; end if;
  if jsonb_array_length(x->'messages') <> 1 or jsonb_array_length(x->'consent') <> 1 or jsonb_array_length(x->'files') <> 1
     or jsonb_array_length(x->'invoices') <> 1 or jsonb_array_length(x->'leads') <> 1 or jsonb_array_length(x->'bookings') <> 1
     or jsonb_array_length(x->'chat_links') <> 1 then raise exception 'FAIL: export sections: %', x; end if;
  if jsonb_array_length(x->'invoices'->0->'payments') <> 1 then raise exception 'FAIL: payments missing from the exported invoice'; end if;
  if x::text ilike '%Mr Lim%' or x::text ilike '%chat-lim%' or x::text ilike '%Mdm Wong%' or x::text like '%a/tan/doc.pdf%' then
    raise exception 'FAIL: export leaks another customer, another business or a storage path'; end if;
  if x::text like '%phone_key%' then raise exception 'FAIL: export includes the internal phone key'; end if;
end $$;

-- who may call: not a tutor, not another business's owner, not signed out
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
do $$ begin
  begin perform public.export_customer_data('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a'); raise exception 'FAIL: a tutor can export';
  exception when insufficient_privilege then null; end;
  begin perform public.erase_customer('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a'); raise exception 'FAIL: a tutor can erase';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1"}';
do $$ begin
  begin perform public.export_customer_data('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a'); raise exception 'FAIL: another business can export';
  exception when insufficient_privilege then null; end;
  begin perform public.erase_customer('10000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-00000000000a'); raise exception 'FAIL: erase worked across businesses';
  exception when others then if sqlstate not in ('P0002') then raise; end if; end;
end $$;
set local role anon;
do $$ begin
  begin perform public.erase_customer('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a'); raise exception 'FAIL: anonymous can erase';
  exception when insufficient_privilege then null; end;
end $$;

-- ERASE: a lesson coming up blocks it
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
update public.bookings set parent_contact_id = '30000000-0000-0000-0000-00000000000a' where id = '50000000-0000-0000-0000-00000000000d';
do $$ begin
  begin perform public.erase_customer('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a'); raise exception 'FAIL: erased with a lesson coming up';
  exception when sqlstate 'P0001' then null; end;
end $$;
update public.bookings set parent_contact_id = '30000000-0000-0000-0000-00000000000d' where id = '50000000-0000-0000-0000-00000000000d';

-- ERASE for real
do $$
declare r jsonb := public.erase_customer('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a');
begin
  if (r->>'erased_customers')::int <> 2 or r->'file_paths' <> '["a/tan/doc.pdf"]'::jsonb or (r->>'invoices_kept')::int <> 1 or (r->>'invoice_links_switched_off')::int <> 1 then
    raise exception 'FAIL: result %', r; end if;
end $$;
reset role;

do $$
declare inv uuid := (select v::uuid from t where k = 'inv');
begin
  if exists (select 1 from public.contacts where id in ('30000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000c1')) then raise exception 'FAIL: customer or child still there'; end if;
  if exists (select 1 from public.messages where contact_id = '30000000-0000-0000-0000-00000000000a') or exists (select 1 from public.consent_records where contact_id = '30000000-0000-0000-0000-00000000000a')
     or exists (select 1 from public.contact_files where contact_id = '30000000-0000-0000-0000-00000000000a') then raise exception 'FAIL: records of the customer remain'; end if;
  if exists (select 1 from public.leads where parent_name = 'Mdm Tan' or phone = '91110001' or notes = 'call back') then raise exception 'FAIL: lead keeps the customer''s details'; end if;
  if not exists (select 1 from public.leads where id = '40000000-0000-0000-0000-00000000000a' and parent_name = 'Erased customer') then raise exception 'FAIL: lead row should stay, anonymised'; end if;
  if exists (select 1 from public.bot_sessions where chat_id = 'chat-tan') or exists (select 1 from public.chat_links where chat_id = 'chat-tan') then raise exception 'FAIL: bot session or chat link remains'; end if;
  if (select student_name from public.bookings where id = '50000000-0000-0000-0000-00000000000a') <> 'Erased customer'
     or (select bot_key from public.bookings where id = '50000000-0000-0000-0000-00000000000a') is not null then raise exception 'FAIL: past booking keeps the name'; end if;
  -- the books stay: the invoice and its payment, with the link switched off for good
  if not exists (select 1 from public.invoices where id = inv and paid_cents = 10000 and contact_id is null) then raise exception 'FAIL: invoice missing or changed'; end if;
  if (select count(*) from public.invoice_payments where invoice_id = inv) <> 1 then raise exception 'FAIL: payment lost'; end if;
  if exists (select 1 from public.invoice_links where invoice_id = inv and revoked_at is null) then raise exception 'FAIL: invoice link still live'; end if;
  if not exists (select 1 from public.invoice_links where invoice_id = inv and revoked_reason = 'erased') then raise exception 'FAIL: link not marked erased'; end if;
  -- the change log says a contact was deleted, with ids and field names only
  if not exists (select 1 from public.audit_log where table_name = 'contacts' and action = 'delete' and row_id = '30000000-0000-0000-0000-00000000000a') then raise exception 'FAIL: erasure not in the change log'; end if;
  -- everyone else is untouched
  if not exists (select 1 from public.contacts where id = '30000000-0000-0000-0000-00000000000d' and name = 'Mr Lim' and phone = '91110002' and notes = 'keep me')
     or not exists (select 1 from public.contacts where id = '30000000-0000-0000-0000-00000000000b' and name = 'Mdm Wong')
     or not exists (select 1 from public.messages where body = 'keep') or not exists (select 1 from public.chat_links where chat_id = 'chat-lim')
     or not exists (select 1 from public.bot_sessions where chat_id = 'chat-lim')
     or (select student_name from public.bookings where id = '50000000-0000-0000-0000-00000000000d') <> 'Lim Kid' then raise exception 'FAIL: another customer was changed'; end if;
end $$;
select 'PASS';
rollback;

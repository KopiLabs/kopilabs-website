-- New invoices get their link at once. With "send automatically" off (the default) nothing is queued; with it on, an invoice for a customer who has a chat is queued
-- for the bot, one for a customer with no chat is not, and a void or paid invoice leaves the bot's list. Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid');
insert into public.workspaces(id, name) values ('10000000-0000-0000-0000-00000000000a', 'A');
insert into public.members(workspace_id, user_id, role) values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner');
insert into public.channels(id, workspace_id, type, external_id, status) values ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 'telegram', '1001', 'active');
insert into public.chat_links(workspace_id, channel_id, chat_id, role) values ('10000000-0000-0000-0000-00000000000a', '40000000-0000-0000-0000-000000000001', '555', 'parent');
insert into public.contacts(id, workspace_id, kind, name, channel, chat_id) values
  ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mdm Tan', 'telegram', '555'),
  ('30000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mr Lim (no chat)', null, null);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; tan uuid := '30000000-0000-0000-0000-00000000000a'; lim uuid := '30000000-0000-0000-0000-00000000000b';
        it jsonb := '[{"description":"x","quantity":1,"unit_price_cents":10000}]'; a uuid; b uuid; c uuid; d uuid; e uuid; t text;
begin
  -- off by default: a link, but nothing queued
  a := public.create_invoice(w, tan, it);
  if (select count(*) from public.invoice_links where invoice_id = a and revoked_at is null) <> 1 then raise exception 'FAIL: a new invoice has no link'; end if;
  t := public.get_invoice_link(a);
  if t is null or (select count(*) from public.invoice_links where invoice_id = a) <> 1 then raise exception 'FAIL: viewing made a second link'; end if;
  if (select count(*) from public.invoice_sends) <> 0 then raise exception 'FAIL: queued with the setting off'; end if;

  -- on: queued for a customer with a chat; not for one with no chat, nor for an invoice with no customer
  reset role;
  update public.workspaces set settings = jsonb_set(coalesce(settings, '{}'), '{invoice}', '{"auto_send": true}') where id = w;
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
  b := public.create_invoice(w, tan, it);
  c := public.create_invoice(w, lim, it);
  if (select count(*) from public.invoice_sends where invoice_id = b) <> 1 then raise exception 'FAIL: not queued with the setting on'; end if;
  if (select count(*) from public.invoice_sends where invoice_id in (a, c)) <> 0 then raise exception 'FAIL: queued the wrong invoice'; end if;
  if (select count(*) from public.invoice_links where invoice_id = c and revoked_at is null) <> 1 then raise exception 'FAIL: no link for the customer with no chat'; end if;

  -- the bot sees it, once; paying or voiding takes it off the list
  reset role;
  set local role service_role;
  if (select count(*) from public.bot_due_invoice_messages() where invoice_id = b and chat_id = '555') <> 1 then raise exception 'FAIL: bot does not see the automatic send'; end if;
  reset role;
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
  d := public.create_invoice(w, tan, it);
  perform public.set_invoice_status(d, 'void');
  perform public.set_invoice_status(b, 'paid', 'cash');
  reset role;
  set local role service_role;
  if exists (select 1 from public.bot_due_invoice_messages() where invoice_id in (b, d)) then raise exception 'FAIL: a paid or void invoice is still on the bot list'; end if;
  reset role;
end $$;
select 'PASS';
rollback;

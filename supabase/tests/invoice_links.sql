-- Invoice links and sending: one live private link per invoice, the same code every time; replaced by staff; switched off when the invoice is voided; only owner and admin
-- of the business can make or replace one; the public lookup and the bot functions are service role only; the bot's claim is true once, can be released, and a customer
-- with no chat comes back with chat_id null. Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid'), ('00000000-0000-0000-0000-0000000000a2', 'front-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner-b@test.invalid');
insert into public.workspaces(id, name) values ('10000000-0000-0000-0000-00000000000a', 'A'), ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.members(workspace_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'front_desk'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.channels(id, workspace_id, type, external_id, status) values ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 'telegram', '1001', 'active');
insert into public.chat_links(workspace_id, channel_id, chat_id, role) values ('10000000-0000-0000-0000-00000000000a', '40000000-0000-0000-0000-000000000001', '555', 'parent');
insert into public.contacts(id, workspace_id, kind, name, channel, chat_id) values
  ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mdm Tan', 'telegram', '555'),
  ('30000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000a', 'parent', 'Mr Lim (no chat)', null, null);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; ch uuid := '40000000-0000-0000-0000-000000000001';
        a uuid; b uuid; c uuid; t1 text; t2 text; t3 text; r record; n int;
begin
  a := public.create_invoice(w, '30000000-0000-0000-0000-00000000000a', '[{"description":"x","quantity":1,"unit_price_cents":10000}]'::jsonb);
  b := public.create_invoice(w, '30000000-0000-0000-0000-00000000000b', '[{"description":"x","quantity":1,"unit_price_cents":5000}]'::jsonb);
  c := public.create_invoice(w, '30000000-0000-0000-0000-00000000000a', '[{"description":"x","quantity":1,"unit_price_cents":7000}]'::jsonb);

  -- one link per invoice, made on first use, the same code every time
  t1 := public.get_invoice_link(a);
  if t1 !~ '^[0-9a-f]{64}$' then raise exception 'FAIL: link code looks wrong: %', t1; end if;
  if public.get_invoice_link(a) <> t1 or public.get_invoice_link(a) <> t1 then raise exception 'FAIL: the link changed between calls'; end if;
  if public.get_invoice_link(b) = t1 then raise exception 'FAIL: two invoices share a link'; end if;
  if (select count(*) from public.invoice_links where invoice_id = a) <> 1 then raise exception 'FAIL: more than one link for an invoice'; end if;

  -- replacing switches the old one off and makes a new one
  t2 := public.regenerate_invoice_link(a);
  if t2 = t1 then raise exception 'FAIL: replacing kept the same code'; end if;
  if (select count(*) from public.invoice_links where invoice_id = a and revoked_at is null) <> 1 or (select revoked_reason from public.invoice_links where token = t1) <> 'replaced' then
    raise exception 'FAIL: old link not switched off'; end if;
  if public.get_invoice_link(a) <> t2 then raise exception 'FAIL: the new link is not the one in use'; end if;

  -- front desk, another business and strangers cannot make, replace or send
  set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
  begin perform public.get_invoice_link(a); raise exception 'FAIL: front desk got a link'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.regenerate_invoice_link(a); raise exception 'FAIL: front desk replaced a link'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.request_invoice_send(a); raise exception 'FAIL: front desk queued a send'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (select count(*) from public.invoice_links) <> 0 then raise exception 'FAIL: front desk reads links'; end if;
  set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1"}';
  begin perform public.get_invoice_link(a); raise exception 'FAIL: another business got a link'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (select count(*) from public.invoice_links) <> 0 or (select count(*) from public.invoice_sends) <> 0 then raise exception 'FAIL: another business reads links'; end if;
  set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';

  -- nobody can write the link tables directly
  begin update public.invoice_links set revoked_at = null; raise exception 'FAIL: wrote links directly'; exception when insufficient_privilege then null; end;
  begin insert into public.invoice_links(workspace_id, invoice_id, token) values (w, c, repeat('a', 64)); raise exception 'FAIL: inserted a link directly'; exception when insufficient_privilege then null; end;

  -- sending: queued once, however often it is asked; only unpaid invoices
  perform public.request_invoice_send(a);
  if public.request_invoice_send(a) <> (select id from public.invoice_sends where invoice_id = a) then raise exception 'FAIL: asking twice queued twice'; end if;
  perform public.request_invoice_send(b);
  perform public.request_invoice_send(c);
  perform public.set_invoice_status(c, 'paid', 'cash');
  begin perform public.request_invoice_send(c); raise exception 'FAIL: queued a paid invoice'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;

  -- the public lookup and the bot functions are not for staff or visitors
  begin perform * from public.invoice_link_lookup(t2); raise exception 'FAIL: staff ran the public lookup'; exception when insufficient_privilege then null; end;
  begin perform * from public.bot_due_invoice_messages(); raise exception 'FAIL: staff ran a bot function'; exception when insufficient_privilege then null; end;
  begin perform public.bot_claim_invoice_message(a, ch, '555'); raise exception 'FAIL: staff claimed'; exception when insufficient_privilege then null; end;
  reset role;
  set local role anon;
  begin perform * from public.invoice_link_lookup(t2); raise exception 'FAIL: a visitor ran the lookup'; exception when insufficient_privilege then null; end;
  begin perform public.get_invoice_link(a); raise exception 'FAIL: a visitor got a link'; exception when insufficient_privilege then null; end;
  reset role;

  -- the public lookup: a live code, a switched-off code and a made-up one
  set local role service_role;
  select * into r from public.invoice_link_lookup(t2);
  if r.invoice_id <> a or r.workspace_id <> w or not r.live then raise exception 'FAIL: lookup of a live link'; end if;
  select * into r from public.invoice_link_lookup(t1);
  if r.invoice_id <> a or r.live then raise exception 'FAIL: lookup of a replaced link'; end if;
  if exists (select 1 from public.invoice_link_lookup(repeat('0', 64))) then raise exception 'FAIL: lookup of a made-up code'; end if;
  begin update public.invoice_links set revoked_at = null; raise exception 'FAIL: service role wrote links'; exception when insufficient_privilege then null; end;
  begin delete from public.invoice_sends; raise exception 'FAIL: service role deleted a send'; exception when insufficient_privilege then null; end;

  -- the bot's list: the customer with a chat comes back with it, the one without comes back with chat_id null, the paid one is not there
  select count(*) into n from public.bot_due_invoice_messages();
  if n <> 2 then raise exception 'FAIL: bot list has % rows, expected 2', n; end if;
  select * into r from public.bot_due_invoice_messages() where invoice_id = a;
  if r.chat_id <> '555' or r.channel_id <> ch or r.link_token <> t2 or r.total_cents <> 10000 or r.balance_cents <> 10000 or r.number is null then raise exception 'FAIL: bot row %', r; end if;
  if (select chat_id from public.bot_due_invoice_messages() where invoice_id = b) is not null then raise exception 'FAIL: a customer with no chat got a chat'; end if;

  -- a claim is true once, so a second place running the bot cannot send it again; released when the message never arrived
  if not public.bot_claim_invoice_message(a, ch, '555') then raise exception 'FAIL: first claim refused'; end if;
  if public.bot_claim_invoice_message(a, ch, '555') then raise exception 'FAIL: second claim allowed'; end if;
  if exists (select 1 from public.bot_due_invoice_messages() where invoice_id = a) then raise exception 'FAIL: a claimed invoice is still listed'; end if;
  if not public.bot_release_invoice_message(a, ch, '555') or public.bot_release_invoice_message(a, ch, '555') then raise exception 'FAIL: release'; end if;
  if not exists (select 1 from public.bot_due_invoice_messages() where invoice_id = a) then raise exception 'FAIL: a released invoice is not listed again'; end if;
  if not public.bot_claim_invoice_message(a, ch, '555') then raise exception 'FAIL: claim after release'; end if;
  if public.bot_claim_invoice_message(c, ch, '555') then raise exception 'FAIL: claimed a paid invoice'; end if;

  -- no chat: the bot marks it, it leaves the list, and the team can see why
  if not public.bot_mark_invoice_unsent(b) or public.bot_mark_invoice_unsent(b) then raise exception 'FAIL: marking unsent'; end if;
  if exists (select 1 from public.bot_due_invoice_messages() where invoice_id = b) then raise exception 'FAIL: unsent invoice is still listed'; end if;
  if public.bot_mark_invoice_unsent(a) then raise exception 'FAIL: marked an invoice unsent after it was sent'; end if;
  reset role;
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
  if (select no_chat_at from public.invoice_sends where invoice_id = b) is null then raise exception 'FAIL: staff cannot see that it was not sent'; end if;
  if (select count(*) from public.invoice_send_claims) <> 1 then raise exception 'FAIL: staff cannot see that it was sent'; end if;
  set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
  if (select count(*) from public.invoice_send_claims) <> 0 or (select count(*) from public.invoice_sends) <> 0 then raise exception 'FAIL: front desk reads sends'; end if;
  set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';

  -- voiding switches the link off for good and takes the invoice out of the queue
  perform public.request_invoice_send(b); -- queued again after the team fixed the customer's chat
  perform public.set_invoice_status(a, 'void');
  if (select revoked_reason from public.invoice_links where token = t2) <> 'voided' then raise exception 'FAIL: voiding left the link on'; end if;
  begin perform public.get_invoice_link(a); raise exception 'FAIL: a void invoice got a link'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.regenerate_invoice_link(a); raise exception 'FAIL: a void invoice got a new link'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.request_invoice_send(a); raise exception 'FAIL: queued a void invoice'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  reset role;
  set local role service_role;
  if exists (select 1 from public.bot_due_invoice_messages() where invoice_id = a) then raise exception 'FAIL: a void invoice is still listed'; end if;
  select * into r from public.invoice_link_lookup(t2);
  if r.live then raise exception 'FAIL: a voided link still opens'; end if;
  if public.bot_claim_invoice_message(a, ch, '555') then raise exception 'FAIL: claimed a void invoice'; end if;
  reset role;
end $$;
select 'PASS';
rollback;

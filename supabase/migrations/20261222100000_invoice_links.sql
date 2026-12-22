-- Private invoice links, and sending an invoice to the customer's chat. Add only: new tables and functions; no existing table or function changes
-- (one new trigger on invoices switches a link off when the invoice is voided).
--
-- A link is a long random code (256 bits, never the invoice number) that opens the current invoice, and its receipt once paid, with no login.
-- Each invoice has at most one live link; it is made once and never changes until staff replace it. Voiding the invoice switches it off.
-- Sending: staff press "Send to customer's chat", which queues the invoice; the bot picks queued invoices up, claims each one so it is never sent twice
-- (same pattern as reminders), and sends the link. A customer with no chat is still returned (chat_id null) so the bot can tell the team.

-- 1. Links --------------------------------------------------------------------------------------------------------------------------------------
create table public.invoice_links (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces(id) on delete cascade,
  invoice_id     uuid not null references public.invoices(id) on delete cascade,
  token          text not null unique check (token ~ '^[0-9a-f]{64}$'),
  created_at     timestamptz not null default now(),
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  revoked_at     timestamptz,
  revoked_reason text check (revoked_reason in ('voided', 'replaced')),
  check ((revoked_at is null) = (revoked_reason is null))
);
create unique index invoice_links_one_live on public.invoice_links(invoice_id) where revoked_at is null;
create index invoice_links_invoice_idx on public.invoice_links(invoice_id);

-- 2. Send requests and the bot's claims -------------------------------------------------------------------------------------------------------
create table public.invoice_sends (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  invoice_id   uuid not null references public.invoices(id) on delete cascade,
  requested_at timestamptz not null default now(),
  requested_by uuid default auth.uid() references auth.users(id) on delete set null,
  no_chat_at   timestamptz -- set by the bot when the customer has no chat, so the team knows to send the link themselves
);
create index invoice_sends_invoice_idx on public.invoice_sends(invoice_id, requested_at desc);
create index invoice_sends_open_idx on public.invoice_sends(requested_at) where no_chat_at is null;

create table public.invoice_send_claims (
  send_id    uuid not null references public.invoice_sends(id) on delete cascade,
  channel_id uuid not null,
  chat_id    text not null,
  claimed_at timestamptz not null default now(),
  primary key (send_id, channel_id, chat_id)
);

alter table public.invoice_links enable row level security;
alter table public.invoice_sends enable row level security;
alter table public.invoice_send_claims enable row level security;
create policy invoice_links_read on public.invoice_links for select using (public.is_staff(workspace_id));
create policy invoice_sends_read on public.invoice_sends for select using (public.is_staff(workspace_id));
create policy invoice_send_claims_read on public.invoice_send_claims for select using (exists (select 1 from public.invoice_sends s where s.id = send_id and public.is_staff(s.workspace_id))); -- so the dashboard can say "sent"

revoke all on public.invoice_links, public.invoice_sends, public.invoice_send_claims from anon, authenticated;
grant select on public.invoice_links, public.invoice_sends, public.invoice_send_claims to authenticated;
grant select on public.invoice_links, public.invoice_sends, public.invoice_send_claims to service_role;
-- Supabase grants the service role everything by default; the link and send records are written only by the functions below.
revoke insert, update, delete, truncate on public.invoice_links, public.invoice_sends, public.invoice_send_claims from service_role;

-- 3. Staff functions ---------------------------------------------------------------------------------------------------------------------------
-- the live link of an invoice, made if there is none. Internal: callers have already checked who may do this.
create function public._live_invoice_link(p_invoice uuid) returns text
language plpgsql security definer set search_path = public as $$
declare i record; t text;
begin
  select id, workspace_id, status into i from public.invoices where id = p_invoice;
  if not found then raise exception 'Not found' using hint = 'not_found'; end if;
  if i.status = 'void' then raise exception 'A void invoice has no link' using hint = 'void'; end if;
  select token into t from public.invoice_links where invoice_id = p_invoice and revoked_at is null;
  if t is null then
    t := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    insert into public.invoice_links(workspace_id, invoice_id, token) values (i.workspace_id, p_invoice, t)
    on conflict (invoice_id) where revoked_at is null do nothing;
    select token into t from public.invoice_links where invoice_id = p_invoice and revoked_at is null; -- another request may have won
  end if;
  return t;
end $$;

-- The invoice's link, made on first use. The same code every time after that.
create function public.get_invoice_link(p_invoice uuid) returns text
language plpgsql security definer set search_path = public as $$
declare w uuid;
begin
  select workspace_id into w from public.invoices where id = p_invoice;
  if w is null or not public.is_staff(w) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  return public._live_invoice_link(p_invoice);
end $$;

-- Switch the current link off and make a new one (for a link that went to the wrong person).
create function public.regenerate_invoice_link(p_invoice uuid) returns text
language plpgsql security definer set search_path = public as $$
declare w uuid; s text;
begin
  select workspace_id, status into w, s from public.invoices where id = p_invoice for update;
  if w is null or not public.is_staff(w) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if s = 'void' then raise exception 'A void invoice has no link' using hint = 'void'; end if;
  update public.invoice_links set revoked_at = now(), revoked_reason = 'replaced' where invoice_id = p_invoice and revoked_at is null;
  return public._live_invoice_link(p_invoice);
end $$;

-- Voiding switches the link off for good (a void invoice never gets a new one).
create function public._invoice_void_revokes_link() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.invoice_links set revoked_at = now(), revoked_reason = 'voided' where invoice_id = new.id and revoked_at is null;
  return new;
end $$;
create trigger invoice_void_revokes_link after update of status on public.invoices
  for each row when (new.status = 'void' and old.status <> 'void') execute function public._invoice_void_revokes_link();

-- "Send to customer's chat": queue the invoice for the bot. Asking again while one is still waiting returns the same request.
create function public.request_invoice_send(p_invoice uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare i record; sid uuid;
begin
  select id, workspace_id, status into i from public.invoices where id = p_invoice for update;
  if not found or not public.is_staff(i.workspace_id) then raise exception 'Not allowed' using hint = 'not_allowed'; end if;
  if i.status <> 'unpaid' then raise exception 'Only an unpaid invoice can be sent' using hint = 'status'; end if;
  perform public._live_invoice_link(p_invoice);
  select s.id into sid from public.invoice_sends s
   where s.invoice_id = p_invoice and s.no_chat_at is null and not exists (select 1 from public.invoice_send_claims c where c.send_id = s.id)
   order by s.requested_at desc limit 1;
  if sid is null then
    insert into public.invoice_sends(workspace_id, invoice_id) values (i.workspace_id, p_invoice) returning id into sid;
  end if;
  return sid;
end $$;

-- 4. The public page (the website calls this with the service role; the code is the only key) ------------------------------------------------
create function public.invoice_link_lookup(p_token text)
returns table(workspace_id uuid, invoice_id uuid, live boolean)
language sql stable security definer set search_path = public as $$
  select l.workspace_id, l.invoice_id, l.revoked_at is null from public.invoice_links l where l.token = p_token
$$;

-- 5. The bot --------------------------------------------------------------------------------------------------------------------------------------
-- Queued invoices, one row per chat of the customer. A customer with no chat comes back once with chat_id null. Rows already claimed are left out.
create function public.bot_due_invoice_messages(p_limit int default 50)
returns table(send_id uuid, workspace_id uuid, invoice_id uuid, number text, customer_name text, total_cents bigint, balance_cents bigint, due_on date,
              link_token text, channel_id uuid, channel_type text, chat_id text)
language sql stable security definer set search_path = public as $$
  select q.send_id, q.workspace_id, q.invoice_id, q.number, q.customer_name, q.total_cents, q.balance_cents, q.due_on, q.link_token, q.channel_id, q.channel_type, q.chat_id from (
    select s.id as send_id, s.workspace_id, i.id as invoice_id, i.number, i.customer_name, i.total_cents, i.total_cents - i.paid_cents as balance_cents, i.due_on, l.token as link_token,
           t.channel_id, t.channel_type, t.chat_id, s.requested_at
    from public.invoice_sends s
    join public.invoices i on i.id = s.invoice_id and i.status = 'unpaid'
    join public.invoice_links l on l.invoice_id = i.id and l.revoked_at is null
    left join lateral public._contact_targets(i.workspace_id, i.contact_id) t on i.contact_id is not null
    where s.no_chat_at is null
      and not exists (select 1 from public.invoice_send_claims c where c.send_id = s.id and c.channel_id = t.channel_id and c.chat_id = t.chat_id)
      and (t.chat_id is not null or not exists (select 1 from public.invoice_send_claims c where c.send_id = s.id))
  ) q order by q.requested_at limit greatest(1, least(coalesce(p_limit, 50), 200))
$$;

-- True for the first caller only: this chat's message for this invoice is theirs to send. False if the invoice is not queued, is void or paid.
create function public.bot_claim_invoice_message(p_invoice uuid, p_channel uuid, p_chat_id text) returns boolean
language plpgsql security definer set search_path = public as $$
declare sid uuid; done boolean;
begin
  select s.id into sid from public.invoice_sends s join public.invoices i on i.id = s.invoice_id
   where s.invoice_id = p_invoice and i.status = 'unpaid' and s.no_chat_at is null
   order by s.requested_at desc limit 1;
  if sid is null then return false; end if;
  insert into public.invoice_send_claims(send_id, channel_id, chat_id) values (sid, p_channel, p_chat_id) on conflict do nothing returning true into done;
  return coalesce(done, false);
end $$;

-- Undo a claim when the message clearly never reached the chat, so the next check tries again. True if a claim went.
create function public.bot_release_invoice_message(p_invoice uuid, p_channel uuid, p_chat_id text) returns boolean
language plpgsql security definer set search_path = public as $$
declare done boolean;
begin
  delete from public.invoice_send_claims c using public.invoice_sends s
   where c.send_id = s.id and s.invoice_id = p_invoice and c.channel_id = p_channel and c.chat_id = p_chat_id
  returning true into done;
  return coalesce(done, false);
end $$;

-- The customer has no chat to send to: the request leaves the list and the dashboard says "send the link yourself". True if it was open.
create function public.bot_mark_invoice_unsent(p_invoice uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.invoice_sends set no_chat_at = now() where invoice_id = p_invoice and no_chat_at is null
     and not exists (select 1 from public.invoice_send_claims c where c.send_id = invoice_sends.id);
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- 6. Who may run what -----------------------------------------------------------------------------------------------------------------------------
revoke execute on function public._live_invoice_link(uuid), public.get_invoice_link(uuid), public.regenerate_invoice_link(uuid), public.request_invoice_send(uuid),
  public.invoice_link_lookup(text), public.bot_due_invoice_messages(int), public.bot_claim_invoice_message(uuid, uuid, text),
  public.bot_release_invoice_message(uuid, uuid, text), public.bot_mark_invoice_unsent(uuid), public._invoice_void_revokes_link() from public, anon, authenticated, service_role;
grant execute on function public.get_invoice_link(uuid), public.regenerate_invoice_link(uuid), public.request_invoice_send(uuid) to authenticated;
grant execute on function public.invoice_link_lookup(text), public.bot_due_invoice_messages(int), public.bot_claim_invoice_message(uuid, uuid, text),
  public.bot_release_invoice_message(uuid, uuid, text), public.bot_mark_invoice_unsent(uuid) to service_role;

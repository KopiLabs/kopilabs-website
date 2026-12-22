-- Every new invoice gets its private link at once, and, when the business has turned on "Send new invoices to the customer's chat automatically"
-- (workspaces.settings -> invoice -> auto_send, off unless set), an invoice for a customer who has a chat is queued for the bot. That covers invoices
-- made by staff and by the bot. A customer with no chat is left alone (staff copy the link), so the team is not told about every walk-in.
-- Add only: one trigger and one function; the links and the queue are the ones from invoice_links.

create function public._invoice_made_link_and_send() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._live_invoice_link(new.id);
  if new.status = 'unpaid' and new.contact_id is not null
     and coalesce((select w.settings -> 'invoice' ->> 'auto_send' from public.workspaces w where w.id = new.workspace_id), '') = 'true'
     and exists (select 1 from public._contact_targets(new.workspace_id, new.contact_id)) then
    insert into public.invoice_sends(workspace_id, invoice_id) values (new.workspace_id, new.id);
  end if;
  return new;
end $$;
revoke execute on function public._invoice_made_link_and_send() from public, anon, authenticated, service_role;
create trigger invoice_made_link_and_send after insert on public.invoices for each row execute function public._invoice_made_link_and_send();

-- invoices made before this: give every unpaid one its link, so Copy link works on the whole list
insert into public.invoice_links(workspace_id, invoice_id, token)
select i.workspace_id, i.id, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
from public.invoices i
where i.status = 'unpaid' and not exists (select 1 from public.invoice_links l where l.invoice_id = i.id and l.revoked_at is null);

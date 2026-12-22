-- Receipt link for the customer's payment message. Add only: one new bot function, nothing existing changes.
--
-- When the team records a payment, the database already raises invoice_paid / invoice_part_paid for the customer's chat (thank-you, credits, balance). What that
-- message could not carry was a way to open the receipt. The customer's private invoice link already opens the receipt once a payment exists (its Receipt tab), so
-- the bot asks for that link here and adds it to the message. Scoped to the business; returns nothing when there is nothing to show: no payment recorded
-- (or all payments undone), or the invoice is void (its link is switched off for good). The link is made on first use for older paid invoices that have none.

create function public.bot_receipt_link(p_workspace uuid, p_invoice uuid)
returns table(invoice_number text, receipt_number text, link_token text, paid_cents bigint, balance_cents bigint)
language plpgsql security definer set search_path = public as $$
declare i record;
begin
  select x.id, x.number, x.receipt_number as rn, x.status, x.paid_cents as paid, x.total_cents as total into i
    from public.invoices x where x.id = p_invoice and x.workspace_id = p_workspace;
  if not found or i.status = 'void' or i.paid <= 0 or i.rn is null then return; end if;
  return query select i.number, i.rn, public._live_invoice_link(p_invoice), i.paid, i.total - i.paid;
end $$;

revoke execute on function public.bot_receipt_link(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.bot_receipt_link(uuid, uuid) to service_role;

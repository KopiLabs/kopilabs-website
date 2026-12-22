-- Customer data rights (PDPA): see everything held about one customer, and erase one customer completely.
--
--   export_customer_data(p_workspace, p_contact)  -> jsonb   a business owner or admin answers an "access request"
--   erase_customer(p_workspace, p_contact)        -> jsonb   removes the customer, their children's records and every copy
--                                                            of their name, phone and chat id; returns the file paths to remove
--
-- Both are for the signed-in owner or admin of that business only (is_staff). Nothing is exposed to the bot or the public.
--
-- What erase keeps, on purpose (the business must keep its accounts):
--   * invoices, payments, refunds and receipts, with the customer's name and contact details as printed on them.
--     The private invoice and receipt links are switched off, so nobody can open them any more.
--   * past bookings, with the student's name replaced by "Erased customer" so reports still add up.
-- Everything else goes: contact record, notes, custom fields, files, chat messages, hand-offs, follow-ups, activity,
-- consent records, packages, notifications, bot sessions, chat links and old lead rows.
-- The change log records that a contact row was deleted (ids only, never values).

alter table public.invoice_links drop constraint invoice_links_revoked_reason_check;
alter table public.invoice_links add constraint invoice_links_revoked_reason_check
  check (revoked_reason = any (array['voided'::text, 'replaced'::text, 'erased'::text]));

create or replace function public.export_customer_data(p_workspace uuid, p_contact uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ids uuid[];
  chats text[];
  r jsonb;
begin
  if not public.is_staff(p_workspace) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.contacts where id = p_contact and workspace_id = p_workspace) then
    raise exception 'customer not found' using errcode = 'P0002';
  end if;

  select array_agg(id) into ids from (
    select p_contact as id
    union select c.id from public.contacts c where c.workspace_id = p_workspace and c.parent_id = p_contact
  ) x;
  select coalesce(array_agg(distinct c.chat_id) filter (where c.chat_id is not null), '{}') into chats
    from public.contacts c where c.workspace_id = p_workspace and c.id = any(ids);

  select jsonb_build_object(
    'exported_at', now(),
    'about', 'Everything held about this customer and their linked records.',
    'customers', coalesce((select jsonb_agg(to_jsonb(c) - 'phone_key' order by c.created_at) from public.contacts c
                            where c.workspace_id = p_workspace and c.id = any(ids)), '[]'),
    'custom_fields', coalesce((select jsonb_agg(jsonb_build_object('field', f.label, 'value', v.value))
                                from public.contact_field_values v join public.custom_fields f on f.id = v.field_id
                                where v.workspace_id = p_workspace and v.contact_id = any(ids)), '[]'),
    'consent', coalesce((select jsonb_agg(to_jsonb(x) order by x.agreed_at) from public.consent_records x
                          where x.workspace_id = p_workspace and x.contact_id = any(ids)), '[]'),
    'bookings', coalesce((select jsonb_agg(to_jsonb(b) order by b.start_at) from public.bookings b
                           where b.workspace_id = p_workspace
                             and (b.parent_contact_id = any(ids) or b.student_contact_id = any(ids))), '[]'),
    'messages', coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at) from public.messages m
                           where m.workspace_id = p_workspace and m.contact_id = any(ids)), '[]'),
    'notes_and_activity', coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at) from public.activity a
                                     where a.workspace_id = p_workspace and a.contact_id = any(ids)), '[]'),
    'follow_ups', coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at) from public.follow_ups f
                             where f.workspace_id = p_workspace and f.contact_id = any(ids)), '[]'),
    'files', coalesce((select jsonb_agg(jsonb_build_object('name', f.name, 'type', f.content_type,
                                                           'size_bytes', f.size_bytes, 'uploaded_at', f.created_at)
                                         order by f.created_at) from public.contact_files f
                        where f.workspace_id = p_workspace and f.contact_id = any(ids)), '[]'),
    'packages', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at) from public.customer_packages p
                           where p.workspace_id = p_workspace and p.contact_id = any(ids)), '[]'),
    'invoices', coalesce((select jsonb_agg(to_jsonb(i) || jsonb_build_object(
                    'payments', coalesce((select jsonb_agg(to_jsonb(pm) - 'proofs' order by pm.recorded_at)
                                            from public.invoice_payments pm where pm.invoice_id = i.id), '[]'),
                    'refunds', coalesce((select jsonb_agg(to_jsonb(rf) order by rf.refunded_on)
                                           from public.invoice_refunds rf where rf.invoice_id = i.id), '[]'))
                    order by i.created_at) from public.invoices i
                   where i.workspace_id = p_workspace and i.contact_id = any(ids)), '[]'),
    'leads', coalesce((select jsonb_agg(to_jsonb(l) order by l.created_at) from public.leads l
                        where l.workspace_id = p_workspace and l.contact_id = any(ids)), '[]'),
    'staff_hand_offs', coalesce((select jsonb_agg(to_jsonb(t)) from public.staff_threads t
                                  where t.workspace_id = p_workspace and t.contact_id = any(ids)), '[]'),
    'staff_hand_off_events', coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at) from public.thread_events e
                                        where e.workspace_id = p_workspace and e.contact_id = any(ids)), '[]'),
    'notifications', coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at) from public.notifications n
                                where n.workspace_id = p_workspace and n.contact_id = any(ids)), '[]'),
    'chat_links', coalesce((select jsonb_agg(jsonb_build_object('chat_id', l.chat_id, 'role', l.role,
                                                                'last_used_at', l.last_used_at))
                             from public.chat_links l where l.workspace_id = p_workspace and l.chat_id = any(chats)), '[]')
  ) into r;
  return r;
end $$;

create or replace function public.erase_customer(p_workspace uuid, p_contact uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ids uuid[];
  chats text[];
  paths text[];
  n_invoices int;
  n_links int;
begin
  if not public.is_staff(p_workspace) then raise exception 'not allowed' using errcode = '42501'; end if;
  -- Lock the customer and their children first. Anything being added for them at this moment (an invoice, a booking, a
  -- message) finishes before we go on, so we see it and clean it up; two people erasing the same customer take turns and the
  -- second one gets "customer not found".
  perform 1 from public.contacts where id = p_contact and workspace_id = p_workspace for update;
  if not found then raise exception 'customer not found' using errcode = 'P0002'; end if;
  perform 1 from public.contacts where workspace_id = p_workspace and parent_id = p_contact for update;

  select array_agg(id) into ids from (
    select p_contact as id
    union select c.id from public.contacts c where c.workspace_id = p_workspace and c.parent_id = p_contact
  ) x;

  if exists (select 1 from public.bookings b
              where b.workspace_id = p_workspace and b.status = 'confirmed' and b.start_at > now()
                and (b.parent_contact_id = any(ids) or b.student_contact_id = any(ids))) then
    raise exception 'upcoming bookings' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(distinct c.chat_id) filter (where c.chat_id is not null), '{}') into chats
    from public.contacts c where c.workspace_id = p_workspace and c.id = any(ids);
  select coalesce(array_agg(f.path), '{}') into paths
    from public.contact_files f where f.workspace_id = p_workspace and f.contact_id = any(ids);

  -- switch off the private invoice and receipt links of this customer's invoices
  update public.invoice_links l set revoked_at = now(), revoked_reason = 'erased'
   where l.workspace_id = p_workspace and l.revoked_at is null
     and l.invoice_id in (select i.id from public.invoices i where i.workspace_id = p_workspace and i.contact_id = any(ids));
  get diagnostics n_links = row_count;
  select count(*) into n_invoices from public.invoices i where i.workspace_id = p_workspace and i.contact_id = any(ids);

  -- copies of the name, phone and chat id outside the contact record
  update public.bookings b set student_name = 'Erased customer', bot_key = null
   where b.workspace_id = p_workspace and (b.parent_contact_id = any(ids) or b.student_contact_id = any(ids));
  update public.leads l set parent_name = 'Erased customer', student_name = null, phone = null, notes = null,
                            custom = '{}'::jsonb, bot_key = null, contact_id = null
   where l.workspace_id = p_workspace and l.contact_id = any(ids);
  delete from public.bot_sessions s
   where s.workspace_id = p_workspace and (s.contact_id = any(ids) or s.chat_id = any(chats));
  delete from public.chat_links k where k.workspace_id = p_workspace and k.chat_id = any(chats) and k.role = 'parent';

  -- the customer, and by cascade notes, custom fields, files rows, messages, hand-offs, follow-ups, activity,
  -- consent, packages and notifications. Invoices keep their printed details and lose the link to the record.
  delete from public.contacts where workspace_id = p_workspace and id = any(ids);

  return jsonb_build_object('erased_customers', coalesce(array_length(ids, 1), 0), 'file_paths', to_jsonb(paths),
                            'invoices_kept', n_invoices, 'invoice_links_switched_off', n_links);
end $$;

revoke all on function public.export_customer_data(uuid, uuid), public.erase_customer(uuid, uuid) from public, anon;
grant execute on function public.export_customer_data(uuid, uuid), public.erase_customer(uuid, uuid) to authenticated;

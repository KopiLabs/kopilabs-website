-- Security advisor clean-up (go-live item 15). No behaviour change.
--   1. Twelve internal helper functions had no fixed search_path (a function that looks things up by name should always look in the
--      same place). ALTER ... SET search_path = public pins it without touching the function body.
--   2. Trigger helpers cannot do anything when called directly, but they were listed as callable through the public API by anonymous and
--      signed-in users. Triggers fire without that permission, so it is removed. phone_key stays callable: other functions call it on
--      behalf of signed-in users.
--   Left as they are on purpose: team_invite_preview (the join page shows the invitation before the person has an account).

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p
            where p.pronamespace = 'public'::regnamespace
              and p.proname in ('phone_key', 'contacts_set_phone_key', '_invite_hash', '_invoice_payments_guard', '_invoice_payments_keep', '_invoice_keep',
                                '_invoice_paid_matches', '_invoice_plan_locked', '_invoice_plan_matches', '_invoice_refunds_guard',
                                '_invoice_refunds_keep', '_invoice_refunded_matches')
  loop
    execute format('alter function %s set search_path = public', r.sig);
  end loop;

  for r in select p.oid::regprocedure as sig from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.prorettype = 'trigger'::regtype
              and p.proname in ('contacts_guard_links', 'contacts_set_phone_key', '_invoice_payments_guard', '_invoice_payments_keep', '_invoice_keep',
                                '_invoice_paid_matches', '_invoice_plan_locked', '_invoice_plan_matches', '_invoice_refunds_guard',
                                '_invoice_refunds_keep', '_invoice_refunded_matches')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;

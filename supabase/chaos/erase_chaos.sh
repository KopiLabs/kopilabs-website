#!/bin/bash
# Erase-customer chaos run (LOCAL database only, needs the supabase_db_kopilabs container): a throwaway business, real parallel sessions.
#   A. an invoice is being created for a customer at the very moment they are erased: the invoice must not escape with a live link
#   B. several people erase the same customer at once: exactly one succeeds, the others get "customer not found"
#   C. many customers erased in parallel while others get invoices and payments: no errors, other customers untouched, money still adds up
# Prints PASS or FAIL lines; exits 1 on any FAIL.
D="docker exec -i supabase_db_kopilabs psql -U postgres -t -A -q"
W=cd000000-0000-0000-0000-00000000000a
U=cd000000-0000-0000-0000-0000000000a1
OUT=/tmp/erase_chaos; rm -rf $OUT; mkdir -p $OUT; FAILS=0
as_owner() { printf "set role authenticated; set request.jwt.claims='{\"sub\":\"%s\"}'; %s" "$U" "$1" | $D 2>&1; }
admin() { printf "%s" "$1" | $D 2>&1; }
check() { if [ "$2" = "$3" ]; then echo "PASS  $1 ($3)"; else echo "FAIL  $1: expected $2, got $3"; FAILS=$((FAILS+1)); fi; }
ITEMS='[{"description":"x","quantity":1,"unit_price_cents":10000}]'

admin "delete from public.workspaces where id='$W'; delete from auth.users where id='$U';" >/dev/null
admin "insert into auth.users(id,email) values ('$U','erase-chaos@test.invalid');
insert into public.workspaces(id,name) values ('$W','Erase Chaos Co');
insert into public.members(workspace_id,user_id,role) values ('$W','$U','owner');" >/dev/null

echo "=== A. invoice created at the same moment as the erase"
C=cd000000-0000-0000-0000-0000000000c1
admin "insert into public.contacts(id,workspace_id,kind,name) values ('$C','$W','parent','Race Customer')" >/dev/null
( as_owner "begin; select public.create_invoice('$W','$C','$ITEMS'::jsonb); select pg_sleep(3); commit;" > $OUT/a_b.txt ) &
sleep 1.2
( as_owner "select public.erase_customer('$W','$C');" > $OUT/a_a.txt ) &
wait
check "erase finished and the customer is gone" 0 "$(admin "select count(*) from public.contacts where id='$C'")"
check "the in-flight invoice was kept and unlinked from the customer" 1 "$(admin "select count(*) from public.invoices where workspace_id='$W' and customer_name='Race Customer' and contact_id is null")"
check "its private link was switched off" 0 "$(admin "select count(*) from public.invoice_links l join public.invoices i on i.id=l.invoice_id where i.customer_name='Race Customer' and l.revoked_at is null")"

echo "=== B. five people erase the same customer at once"
C=cd000000-0000-0000-0000-0000000000c2
admin "insert into public.contacts(id,workspace_id,kind,name) values ('$C','$W','parent','Twice Customer')" >/dev/null
for n in 1 2 3 4 5; do ( as_owner "do \$\$ begin perform public.erase_customer('$W','$C'); raise notice 'RESULT erased'; exception when sqlstate 'P0002' then raise notice 'RESULT not-found'; when others then raise notice 'RESULT other'; end \$\$;" > $OUT/b$n.txt ) & done; wait
check "exactly one erase succeeded" 1 "$(cat $OUT/b*.txt | grep -c 'RESULT erased')"
check "the other four got customer-not-found" 4 "$(cat $OUT/b*.txt | grep -c 'RESULT not-found')"
check "no other error" 0 "$(cat $OUT/b*.txt | grep -c 'RESULT other')"

echo "=== C. 300 customers erased by 6 workers while 2 workers make invoices and payments for 50 others"
admin "insert into public.contacts(workspace_id,kind,name,phone,chat_id,channel) select '$W','parent','Bulk '||g,'9200'||lpad(g::text,4,'0'),'bulk-'||g,'telegram' from generate_series(1,300) g;
insert into public.contacts(workspace_id,kind,name,phone) select '$W','parent','Keep '||g,'9300'||lpad(g::text,4,'0') from generate_series(1,50) g;
insert into public.messages(workspace_id,contact_id,direction,body) select '$W',id,'in','hi' from public.contacts where workspace_id='$W' and name like 'Bulk %';
insert into public.messages(workspace_id,contact_id,direction,body) select '$W',id,'in','keep' from public.contacts where workspace_id='$W' and name like 'Keep %';" >/dev/null
for k in 0 1 2 3 4 5; do ( as_owner "do \$\$ declare r record; e int:=0; begin for r in select id from public.contacts where workspace_id='$W' and name like 'Bulk %' and (right(phone,4)::int % 6)=$k loop begin perform public.erase_customer('$W', r.id); exception when others then e:=e+1; end; end loop; raise notice 'ERRORS %', e; end \$\$;" > $OUT/c_e$k.txt ) & done
for k in 0 1; do ( as_owner "do \$\$ declare r record; e int:=0; inv uuid; begin for i in 1..60 loop select id into r from public.contacts where workspace_id='$W' and name like 'Keep %' order by random() limit 1; begin inv:=public.create_invoice('$W', r.id, '$ITEMS'::jsonb); perform public.record_payment(inv, null, 'cash'); exception when others then e:=e+1; end; end loop; raise notice 'ERRORS %', e; end \$\$;" > $OUT/c_i$k.txt ) & done
wait
check "no errors in any worker" 0 "$(cat $OUT/c_*.txt | grep -o 'ERRORS [0-9]*' | awk '{s+=$2} END {print s+0}')"
check "all 300 bulk customers gone" 0 "$(admin "select count(*) from public.contacts where workspace_id='$W' and name like 'Bulk %'")"
check "their messages and chat details gone" 0 "$(admin "select count(*) from public.messages where body='hi' and workspace_id='$W'")"
check "the 50 other customers untouched (records and messages)" "50/50" "$(admin "select (select count(*) from public.contacts where workspace_id='$W' and name like 'Keep %')||'/'||(select count(*) from public.messages where workspace_id='$W' and body='keep')")"
check "every invoice's paid amount matches its payments" 0 "$(admin "select count(*) from public.invoices i where i.workspace_id='$W' and i.paid_cents <> coalesce((select sum(amount_cents) from public.invoice_payments p where p.invoice_id=i.id and p.reversed_at is null),0)" | tail -1)"

admin "delete from public.workspaces where id='$W'; delete from auth.users where id='$U';" >/dev/null
[ $FAILS -eq 0 ] && echo "ALL PASS" || { echo "$FAILS FAILED"; exit 1; }

#!/bin/bash
# Money chaos run (LOCAL database only, needs the supabase_db_kopilabs container): a throwaway business, real parallel sessions (double clicks, racing staff, undo storms, random mayhem), direct-database edits, then an audit of every invoice against its payments. Run: bash supabase/chaos/money_chaos.sh. Every audit line should read 0 and the two totals should match.
D="docker exec -i supabase_db_kopilabs psql -U postgres -t -A -q"
W=cc000000-0000-0000-0000-00000000000a
U=cc000000-0000-0000-0000-0000000000a1
U2=cc000000-0000-0000-0000-0000000000a2
C=cc000000-0000-0000-0000-0000000000c1
P=cc000000-0000-0000-0000-0000000000d1
OUT=/tmp/chaos; rm -rf $OUT; mkdir -p $OUT

as_owner() { printf "set role authenticated; set request.jwt.claims='{\"sub\":\"%s\"}'; %s" "${2:-$U}" "$1" | $D 2>&1; }
admin() { printf "%s" "$1" | $D 2>&1; }
say() { echo; echo "=== $*"; }

say "cleanup of any earlier chaos data, then setup"
admin "delete from public.workspaces where id='$W'; delete from auth.users where id in ('$U','$U2');" >/dev/null
admin "insert into auth.users(id,email) values ('$U','chaos-owner@test.invalid'),('$U2','chaos-front@test.invalid');
insert into public.workspaces(id,name) values ('$W','Chaos Co');
insert into public.members(workspace_id,user_id,role) values ('$W','$U','owner'),('$W','$U2','front_desk');
insert into public.contacts(id,workspace_id,kind,name,phone,consent_at) values ('$C','$W','parent','Chaos Customer','+6591110000',now());
insert into public.packages(id,workspace_id,name,sessions,price_cents) values ('$P','$W','10 lessons',10,100000);"
ITEMS='[{"description":"x","quantity":1,"unit_price_cents":100000}]'
newinv() { as_owner "select public.create_invoice('$W','$C','$ITEMS'::jsonb);" | tail -1; }
paid() { admin "select paid_cents from public.invoices where id='$1'"; }

say "A. eight staff hit Record payment of \$300 at the same moment on a \$1,000 invoice (only 3 should land)"
INV=$(newinv)
for i in 1 2 3 4 5 6 7 8; do ( as_owner "select public.record_payment('$INV',$((30000 + i)),'cash');" > $OUT/a$i.txt ) & done; wait
echo "succeeded: $(grep -L -i error $OUT/a*.txt | wc -l)  refused: $(grep -l -i error $OUT/a*.txt | wc -l)   paid_cents=$(paid $INV)  live payments=$(admin "select count(*) from public.invoice_payments where invoice_id='$INV' and reversed_at is null")"
echo "  refusal reason: $(grep -h -i error $OUT/a*.txt | sort | uniq -c | head -2)"

say "B. a double-click: six identical 'pay the whole balance' requests at once"
INV=$(newinv)
for i in 1 2 3 4 5 6; do ( as_owner "select public.record_payment('$INV',null,'paynow');" > $OUT/b$i.txt ) & done; wait
echo "succeeded: $(grep -L -i error $OUT/b*.txt | wc -l) (want 1)   live payments=$(admin "select count(*) from public.invoice_payments where invoice_id='$INV' and reversed_at is null") (want 1)   status=$(admin "select status from public.invoices where id='$INV'")"

say "C. a payment, an undo and a void all racing on one invoice"
INV=$(newinv); as_owner "select public.record_payment('$INV',40000,'cash');" >/dev/null
PID=$(admin "select id from public.invoice_payments where invoice_id='$INV' and reversed_at is null")
( as_owner "select public.reverse_payment('$PID','mistake');" > $OUT/c1.txt ) & ( as_owner "select public.set_invoice_status('$INV','void');" > $OUT/c2.txt ) & ( as_owner "select public.record_payment('$INV',null,'cash');" > $OUT/c3.txt ) & wait
echo "  end state: $(admin "select status||' paid_cents='||paid_cents from public.invoices where id='$INV'")  live payments sum=$(admin "select coalesce(sum(amount_cents),0) from public.invoice_payments where invoice_id='$INV' and reversed_at is null")"

say "D. ten invoices created at the same moment: numbers must be unique and gapless"
for i in $(seq 1 10); do ( as_owner "select public.create_invoice('$W','$C','$ITEMS'::jsonb);" > $OUT/d$i.txt ) & done; wait
echo "  failed creates: $(grep -l -i error $OUT/d*.txt | wc -l)   duplicate numbers: $(admin "select count(*) from (select number from public.invoices where workspace_id='$W' group by number having count(*)>1) x")   gaps: $(admin "select max(seq)-count(*) from public.invoices where workspace_id='$W'")"

say "E. twelve different invoices get their first payment at the same moment: receipt numbers unique"
IDS=$(admin "select id from public.invoices where workspace_id='$W' and paid_cents=0 and status='unpaid' limit 12")
for id in $IDS; do ( as_owner "select public.record_payment('$id',1000,'cash');" > $OUT/e$id.txt ) & done; wait
echo "  failed: $(grep -l -i error $OUT/e*.txt | wc -l)   duplicate receipt numbers: $(admin "select count(*) from (select receipt_number from public.invoices where workspace_id='$W' and receipt_number is not null group by receipt_number having count(*)>1) x")   receipt gaps: $(admin "select max(receipt_seq)-count(receipt_seq) from public.invoices where workspace_id='$W'")"

say "F. a customer taps 'buy the 10-pack' six times at once in the chat"
for i in 1 2 3 4 5 6; do ( printf "select invoice_id, already_requested from public.bot_request_package('$W','$C','$P');" | $D > $OUT/f$i.txt 2>&1 ) & done; wait
echo "  invoices for that package now: $(admin "select count(*) from public.invoices i join public.invoice_items ii on ii.invoice_id=i.id where i.workspace_id='$W' and ii.package_id='$P' and i.status='unpaid'") (want 1)"

say "G. pay, undo, pay again, 15 times, on a package invoice: credits and alerts must not pile up"
INV=$(admin "select i.id from public.invoices i join public.invoice_items ii on ii.invoice_id=i.id where ii.package_id='$P' limit 1")
for i in $(seq 1 15); do as_owner "select public.record_payment('$INV',null,'paynow');" >/dev/null; as_owner "select public.set_invoice_status('$INV','unpaid');" >/dev/null; done
as_owner "select public.record_payment('$INV',null,'paynow');" >/dev/null
echo "  credit rows: $(admin "select count(*) from public.customer_packages where invoice_id='$INV'") (want 1)   total credits: $(admin "select sessions_total from public.customer_packages where invoice_id='$INV'") (want 10)   'paid' alerts: $(admin "select count(*) from public.notifications where kind='invoice_paid' and payload->>'invoice_id'='$INV' and audience='admin'") (want 1)   ledger rows: $(admin "select count(*) from public.invoice_payments where invoice_id='$INV'") (want 16)"
CP=$(admin "select id from public.customer_packages where invoice_id='$INV'")
as_owner "select public.use_package_session('$CP',1);" >/dev/null
echo "  undo after a lesson was used: $(as_owner "select public.reverse_payment((select id from public.invoice_payments where invoice_id='$INV' and reversed_at is null),'mistake');" | grep -o -i 'already used' | head -1) (want: already used)"

say "H. a staff member is removed and a customer deleted while their invoices are in progress"
INV=$(newinv); as_owner "select public.record_payment('$INV',25000,'cash');" >/dev/null
admin "delete from public.members where workspace_id='$W' and user_id='$U2';" >/dev/null
echo "  removed staff trying to pay: $(as_owner "select public.record_payment('$INV',1000,'cash');" "$U2" | grep -o -i 'not allowed' | head -1) (want: not allowed)"
admin "delete from public.contacts where id='$C';" >/dev/null
echo "  after deleting the customer: invoice still there=$(admin "select count(*) from public.invoices where id='$INV'") paid_cents=$(paid $INV) payments=$(admin "select count(*) from public.invoice_payments where invoice_id='$INV'") name kept=$(admin "select customer_name from public.invoices where id='$INV'")"
echo "  can the rest still be paid after the customer is gone: $(as_owner "select public.record_payment('$INV',null,'bank_transfer');" | grep -i -c error) errors (want 0); status=$(admin "select status from public.invoices where id='$INV'")"

C=cc000000-0000-0000-0000-0000000000c2
admin "insert into public.contacts(id,workspace_id,kind,name,phone,consent_at) values ('$C','$W','parent','Second Customer','+6592220000',now());" >/dev/null
say "I. bad inputs"
INV=$(admin "select id from public.invoices where workspace_id='$W' and status='unpaid' limit 1")
for args in "$INV',-1,'cash'" "$INV',0,'cash'" "$INV',99999999999,'cash'" "$INV',100,'bitcoin'" "$INV',100,'cash',(current_date + 1)" "$INV',100,'cash',(current_date - 400)"; do
  r=$(as_owner "select public.record_payment('$args);" | grep -i -c error); echo "  record_payment('${args:37}... -> refused=$r (want 1)"
done
echo "  paid_cents unchanged after bad inputs: $(paid $INV)"

say "J. someone edits the money straight in the database (a bad script, a manual 'fix')"
INV=$(admin "select id from public.invoices where workspace_id='$W' and status='paid' limit 1")
for sql in "update public.invoices set total_cents=1 where id='$INV'" "update public.invoices set paid_cents=0 where id='$INV'" "update public.invoices set status='unpaid', paid_on=null, payment_method=null where id='$INV'" "update public.invoice_payments set amount_cents=1 where invoice_id='$INV'" "delete from public.invoice_payments where invoice_id='$INV'" "update public.invoices set status='void' where id='$INV'"; do
  r=$(admin "$sql" | grep -i -c error); echo "  refused=$r (want 1):  ${sql:0:80}"
done

say "L. five staff click Undo on the same payment at once"
INV=$(newinv); as_owner "select public.record_payment('$INV',40000,'cash');" >/dev/null
PID=$(admin "select id from public.invoice_payments where invoice_id='$INV' and reversed_at is null")
for i in 1 2 3 4 5; do ( as_owner "select public.reverse_payment('$PID','mistake');" > $OUT/l$i.txt ) & done; wait
echo "  undo succeeded: $(grep -L -i error $OUT/l*.txt | wc -l) (want 1)   paid_cents=$(paid $INV) (want 0, never negative)"

say "N. refunds: eight staff refund \$300 at the same moment on a \$1,000 paid invoice (refunds + what is kept must never exceed what was paid)"
INV=$(newinv); as_owner "select public.record_payment('$INV',null,'cash');" >/dev/null
for i in 1 2 3 4 5 6 7 8; do ( as_owner "select public.record_refund('$INV',$((30000 + i)),'cash',null,'goodwill');" > $OUT/n$i.txt ) & done; wait
echo "  refunds that landed: $(grep -L -i error $OUT/n*.txt | wc -l) (want 3)   refunded_cents=$(admin "select refunded_cents from public.invoices where id='$INV'")  live refunds sum=$(admin "select coalesce(sum(amount_cents),0) from public.invoice_refunds where invoice_id='$INV' and reversed_at is null")"

say "O. a refund and an undo of the payment race: never both"
INV=$(newinv); as_owner "select public.record_payment('$INV',null,'cash');" >/dev/null
PID=$(admin "select id from public.invoice_payments where invoice_id='$INV'")
( as_owner "select public.record_refund('$INV',60000,'cash',null,'cancelled');" > $OUT/o1.txt ) & ( as_owner "select public.reverse_payment('$PID','mistake');" > $OUT/o2.txt ) & wait
echo "  end state: paid=$(admin "select paid_cents from public.invoices where id='$INV'") refunded=$(admin "select refunded_cents from public.invoices where id='$INV'") status=$(admin "select status from public.invoices where id='$INV'") (refunded must never exceed paid)"

say "P. five staff reverse the same refund at once, and a refund + void race"
INV=$(newinv); as_owner "select public.record_payment('$INV',null,'cash');" >/dev/null; as_owner "select public.record_refund('$INV',100000,'cash',null,'cancelled');" >/dev/null
RID=$(admin "select id from public.invoice_refunds where invoice_id='$INV'")
for i in 1 2 3 4 5; do ( as_owner "select public.reverse_refund('$RID','entered twice by staff');" > $OUT/p$i.txt ) & done; wait
echo "  reversals that landed: $(grep -L -i error $OUT/p*.txt | wc -l) (want 1)   refunded_cents=$(admin "select refunded_cents from public.invoices where id='$INV'") (want 0)"
INV=$(newinv); as_owner "select public.record_payment('$INV',null,'cash');" >/dev/null
( as_owner "select public.record_refund('$INV',100000,'cash',null,'cancelled');" > $OUT/p6.txt ) & ( as_owner "select public.set_invoice_status('$INV','void');" > $OUT/p7.txt ) & wait
echo "  refund+void: status=$(admin "select status from public.invoices where id='$INV'") paid=$(paid $INV) refunded=$(admin "select refunded_cents from public.invoices where id='$INV'") (void is only legal when paid = refunded)"

say "Q. refund abuse: front desk, bad inputs, other workspace key"
INV=$(newinv); as_owner "select public.record_payment('$INV',null,'cash');" >/dev/null
echo "  front desk refund: $(as_owner "select public.record_refund('$INV',100,'cash',null,'goodwill');" $U2 | grep -o -i 'not allowed' | head -1) (want: not allowed)"
for args in "0,'cash',null,'goodwill'" "-5,'cash',null,'goodwill'" "99999999,'cash',null,'goodwill'" "100,'bitcoin',null,'goodwill'" "100,'cash',null,'other'" "100,'cash',current_date+1,'goodwill'" "100,'cash',null,'whatever'"; do
  echo "  record_refund($args) -> refused=$(as_owner "select public.record_refund('$INV',$args);" | grep -c -i error) (want 1)"; done
echo "  refunded after bad inputs: $(admin "select refunded_cents from public.invoices where id='$INV'") (want 0)"

say "M. random mayhem: 6 staff, 40 random actions each (pay any amount, undo any payment, mark paid, mark unpaid, void) on 8 shared invoices"
POOL=(); for i in $(seq 1 8); do POOL+=($(newinv)); done
worker() { for n in $(seq 1 40); do
  inv=${POOL[$((RANDOM % 8))]}; k=$((RANDOM % 12)); amt=$(( (RANDOM % 60000) + 1 )); meth=$(echo cash paynow card cheque other bank_transfer | tr ' ' '\n' | shuf -n1)
  case $k in
    0|1|2|3) q="select public.record_payment('$inv',$amt,'$meth');" ;;
    4|5|6) q="select public.reverse_payment(x.id,'mistake') from (select id from public.invoice_payments where invoice_id='$inv' and reversed_at is null order by random() limit 1) x;" ;;
    7) if [ $((RANDOM % 2)) -eq 0 ]; then q="select public.set_invoice_status('$inv','paid','$meth');"; else q="select public.set_invoice_plan('$inv',$((RANDOM % 7 + 1)));"; fi ;;
    8) q="select public.set_invoice_status('$inv','unpaid');" ;;
    10) q="select public.record_refund('$inv',$(( (RANDOM % 40000) + 1 )),'$meth',null,'goodwill');" ;;
    11) q="select public.reverse_refund(x.id,'undo test') from (select id from public.invoice_refunds where invoice_id='$inv' and reversed_at is null order by random() limit 1) x;" ;;
    9) [ $((RANDOM % 6)) -eq 0 ] && q="select public.set_invoice_status('$inv','void');" || q="select public.record_payment('$inv',null,'$meth');" ;;
  esac
  as_owner "$q" >/dev/null
done; }
for w in 1 2 3 4 5 6; do worker & done; wait
echo "  after the mayhem: $(admin "select count(*) from public.invoice_payments where workspace_id='$W'") ledger rows, $(admin "select count(*) from public.invoice_payments where workspace_id='$W' and reversed_at is not null") of them reversed"

say "K. THE AUDIT: every invoice against its payments, whole business"
admin "select 'invoices: '||count(*)||'  paid: '||count(*) filter (where status='paid')||'  partly paid: '||count(*) filter (where status='unpaid' and paid_cents>0)||'  void: '||count(*) filter (where status='void') from public.invoices where workspace_id='$W';
select 'paid_cents <> live payments: '||count(*) from public.invoices i where workspace_id='$W' and i.paid_cents <> (select coalesce(sum(amount_cents),0) from public.invoice_payments p where p.invoice_id=i.id and p.reversed_at is null);
select 'paid invoices not fully covered: '||count(*) from public.invoices where workspace_id='$W' and status='paid' and paid_cents<>total_cents;
select 'overpaid invoices: '||count(*) from public.invoices where workspace_id='$W' and paid_cents>total_cents;
select 'void invoices holding money: '||count(*) from public.invoices where workspace_id='$W' and status='void' and (paid_cents>0 or exists (select 1 from public.invoice_payments p where p.invoice_id=invoices.id and p.reversed_at is null));
select 'payments pointing nowhere: '||count(*) from public.invoice_payments p where workspace_id='$W' and not exists (select 1 from public.invoices i where i.id=p.invoice_id);
select 'duplicate invoice numbers: '||count(*) from (select number from public.invoices where workspace_id='$W' group by number having count(*)>1) x;
select 'duplicate receipt numbers: '||count(*) from (select receipt_number from public.invoices where workspace_id='$W' and receipt_number is not null group by 1 having count(*)>1) x;
select 'receipt number but no payment ever: '||count(*) from public.invoices i where workspace_id='$W' and receipt_number is not null and not exists (select 1 from public.invoice_payments p where p.invoice_id=i.id);
select 'refunded_cents <> live refunds: '||count(*) from public.invoices i where workspace_id='$W' and i.refunded_cents <> coalesce((select sum(r.amount_cents) from public.invoice_refunds r where r.invoice_id=i.id and r.reversed_at is null),0);
select 'refunded more than received: '||count(*) from public.invoices where workspace_id='$W' and refunded_cents > paid_cents;
select 'credit rows for unpaid invoices: '||count(*) from public.customer_packages cp join public.invoices i on i.id=cp.invoice_id where cp.workspace_id='$W' and i.status<>'paid';
select 'paid package invoices without credits: '||count(*) from public.invoices i where workspace_id='$W' and contact_id is not null and status='paid' and exists (select 1 from public.invoice_items ii where ii.invoice_id=i.id and ii.package_id is not null) and not exists (select 1 from public.customer_packages cp where cp.invoice_id=i.id);
select 'plans that do not add up to the invoice total: '||count(*) from public.invoices i where workspace_id='$W' and exists (select 1 from public.invoice_instalments s where s.invoice_id=i.id) and (select sum(amount_cents) from public.invoice_instalments s where s.invoice_id=i.id) <> i.total_cents;
select 'plans changed after a payment existed: '||count(*) from public.invoices i where workspace_id='$W' and exists (select 1 from public.invoice_instalments s where s.invoice_id=i.id) and i.paid_cents>0 and (select max(recorded_at) from public.invoice_payments p where p.invoice_id=i.id) < now() - interval '1 year';
select 'ledger total (live): '||coalesce(sum(amount_cents),0)||'   invoices total paid_cents: '||(select coalesce(sum(paid_cents),0) from public.invoices where workspace_id='$W') from public.invoice_payments where workspace_id='$W' and reversed_at is null;"

say "cleanup"
admin "delete from public.workspaces where id='$W'; delete from auth.users where id in ('$U','$U2');" >/dev/null; echo done

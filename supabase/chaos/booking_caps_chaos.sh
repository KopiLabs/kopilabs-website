#!/bin/bash
# Booking cap chaos run (LOCAL database only, needs the supabase_db_kopilabs container): a throwaway business and 30 real parallel sessions
# booking at the same moment with the same phone number. The cap is 5 bookings an hour per phone: exactly 5 must get through, however
# many arrive together. Also checks the per-business cap (60 web bookings an hour) holds exactly under a flood of 120. Prints PASS or FAIL; exits 1 on FAIL.
D="docker exec -i supabase_db_kopilabs psql -U postgres -t -A -q"
W=ce000000-0000-0000-0000-00000000000a
SV=ce000000-0000-0000-0000-0000000000a5
OUT=/tmp/booking_caps_chaos; rm -rf $OUT; mkdir -p $OUT; FAILS=0
admin() { printf "%s" "$1" | $D 2>&1; }
check() { if [ "$2" = "$3" ]; then echo "PASS  $1 ($3)"; else echo "FAIL  $1: expected $2, got $3"; FAILS=$((FAILS+1)); fi; }

admin "delete from public.workspaces where id='$W';" >/dev/null
admin "insert into public.workspaces(id,name,slug) values ('$W','Booking Chaos Co','booking-chaos');
insert into public.providers(id,workspace_id,name) select gen_random_uuid(),'$W','Tutor '||g from generate_series(1,6) g;
insert into public.services(id,workspace_id,name,duration_min) values ('$SV','$W','Class',60);
insert into public.provider_services select p.id,'$SV' from public.providers p where p.workspace_id='$W';
insert into public.availability_rules(workspace_id,provider_id,weekday,start_time,end_time) select '$W',p.id,w,'09:00'::time,'17:00'::time from public.providers p cross join generate_series(0,6) w where p.workspace_id='$W';" >/dev/null

book() { # phone, day offset, hour, outfile
  printf "set role service_role; select count(*) from public.web_book('$W','$SV', ((current_date+$2)+time '$3:00') at time zone 'Asia/Singapore', null, 'Chaos Parent', '$1', null, 'Kid', '', 'centre', true);" | $D > "$4" 2>&1; }

for round in 1 2 3; do
  PH="9300000$round"; rm -f $OUT/r*.txt
  for i in $(seq 1 30); do ( book $PH $((30 + i)) 10 $OUT/r$i.txt ) & done; wait
  OK=$(cat $OUT/r*.txt | grep -c '^1$'); REF=$(cat $OUT/r*.txt | grep -c 'Too many bookings')
  check "round $round: 30 at once on one phone, exactly 5 booked" 5 "$OK"
  check "round $round: the other 25 were refused by the cap" 25 "$REF"
done

echo "=== business flood: 120 different phones at once (cap is 60 an hour per business)"
rm -f $OUT/f*.txt
for i in $(seq 1 120); do ( book "9400$(printf %04d $i)" $((100 + i / 8)) $((9 + i % 8)) $OUT/f$i.txt ) & done; wait
TOTAL=$(admin "select count(*) from public.bookings where workspace_id='$W' and source='web' and created_at > now() - interval '1 hour'")
check "the business took exactly 60 web bookings in the hour, however many arrived together" 60 "$TOTAL"
admin "delete from public.workspaces where id='$W';" >/dev/null
[ $FAILS -eq 0 ] && echo "ALL PASS" || { echo "$FAILS FAILED"; exit 1; }

-- closed_hours: closing part of a day blocks only those hours in the real bookable-times engine, counts only bookings that overlap,
-- refuses bad times, and reopening gives the hours back. The old three-argument call still closes the whole day. Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid');
insert into public.workspaces(id, name) values ('10000000-0000-0000-0000-00000000000a', 'A');
insert into public.members(workspace_id, user_id, role) values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner');
insert into public.providers(id, workspace_id, name, active) values ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'P1', true);
insert into public.services(id, workspace_id, name, duration_min, active) values ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'S', 60, true);
insert into public.provider_services(provider_id, service_id) values ('20000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a');
insert into public.availability_rules(workspace_id, provider_id, weekday, start_time, end_time)
select '10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000a', d, '09:00', '18:00' from generate_series(0, 6) d;
insert into public.bookings(workspace_id, provider_id, status, source, mode, start_at, end_at, student_name)
select '10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000a', 'confirmed', 'crm', 'centre',
       (current_date + 10 + t) at time zone 'Asia/Singapore', (current_date + 10 + t + interval '1 hour') at time zone 'Asia/Singapore', 'X'
from unnest(array['10:00', '12:00', '15:00']::time[]) t;      -- before; ends exactly when the closure starts; inside

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare w uuid := '10000000-0000-0000-0000-00000000000a'; s uuid := '30000000-0000-0000-0000-00000000000a'; n int; free int; bad text;
begin
  select count(*) into free from public._bookable_times_all(s, current_date + 11, current_date + 11);
  if free <> 9 then raise exception 'FAIL: expected 9 free hours before closing, got %', free; end if;
  n := public.close_day(w, current_date + 10, 'Training', '13:00', '18:00');
  if n <> 1 then raise exception 'FAIL: only the 3 pm booking is inside the closed hours, got %', n; end if;
  perform public.close_day(w, current_date + 11, null, '13:00', '18:00');
  select string_agg(to_char(start_at at time zone 'Asia/Singapore', 'HH24:MI'), ',' order by start_at) into bad from public._bookable_times_all(s, current_date + 11, current_date + 11);
  if bad is distinct from '09:00,10:00,11:00,12:00' then raise exception 'FAIL: wrong hours left open: %', bad; end if;
  perform public.reopen_day(w, current_date + 11);
  select count(*) into free from public._bookable_times_all(s, current_date + 11, current_date + 11);
  if free <> 9 then raise exception 'FAIL: reopening should give the hours back, got %', free; end if;
  perform public.close_day(p_workspace => w, p_day => current_date + 11, p_reason => null);      -- the old call
  if exists (select 1 from public._bookable_times_all(s, current_date + 11, current_date + 11)) then raise exception 'FAIL: whole day should be closed'; end if;
  begin perform public.close_day(w, current_date + 12, null, '18:00', '13:00'); raise exception 'FAIL: end before start';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.close_day(w, current_date + 12, null, '13:00', null); raise exception 'FAIL: start without end';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
select 'PASS' as result;
rollback;

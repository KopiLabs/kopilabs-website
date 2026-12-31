-- bot_closed_days: a business's closed days in a range, soonest first, both ends included; whole days have no hours,
-- part days have theirs; the reason is never returned; another business's days never show; a reopened day is gone;
-- bad ranges refused; read only; browser roles can't call it. Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner@test.invalid');
insert into public.workspaces(id, name) values
  ('10000000-0000-0000-0000-00000000000a', 'A'),
  ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.closed_days(workspace_id, day, reason, start_time, end_time) values
  ('10000000-0000-0000-0000-00000000000a', '2027-03-26', 'Good Friday', null, null),
  ('10000000-0000-0000-0000-00000000000a', '2027-03-10', 'private: staff illness', null, null),
  ('10000000-0000-0000-0000-00000000000a', '2027-03-12', 'Stocktake', '13:00', '18:00'),
  ('10000000-0000-0000-0000-00000000000a', '2027-04-01', null, null, null),
  ('10000000-0000-0000-0000-00000000000b', '2027-03-11', 'B only', null, null);

set local role service_role;
select set_config('request.jwt.claims', '', true);
do $$
declare wa uuid := '10000000-0000-0000-0000-00000000000a'; wb uuid := '10000000-0000-0000-0000-00000000000b';
        got text; r jsonb;
begin
  -- Soonest first, both ends included, whole and part days, nothing outside the range.
  select string_agg(d.day || ' ' || coalesce(d.start_time::text, '-') || ' ' || coalesce(d.end_time::text, '-'), ', ') into got
    from public.bot_closed_days(wa, '2027-03-10', '2027-03-26') d;
  if got is distinct from '2027-03-10 - -, 2027-03-12 13:00:00 18:00:00, 2027-03-26 - -' then
    raise exception 'FAIL: A''s days are %', got; end if;
  -- Three fields only: never the reason.
  select to_jsonb(d) into r from public.bot_closed_days(wa, '2027-03-10', '2027-03-10') d;
  if (select array_agg(k order by k) from jsonb_object_keys(r) k) <> array['day', 'end_time', 'start_time'] then
    raise exception 'FAIL: fields are %', r; end if;
  -- Another business: only its own days, both ways.
  if (select array_agg(d.day) from public.bot_closed_days(wb, '2027-03-01', '2027-03-31') d) <> array['2027-03-11'::date] then
    raise exception 'FAIL: B sees A''s days'; end if;
  if exists (select 1 from public.bot_closed_days(wa, '2027-03-11', '2027-03-11')) then raise exception 'FAIL: A sees B''s day'; end if;
  if exists (select 1 from public.bot_closed_days(gen_random_uuid(), '2027-03-01', '2027-03-31')) then raise exception 'FAIL: unknown business'; end if;
  -- 62 days is allowed; more, backwards or empty is refused.
  perform public.bot_closed_days(wa, '2027-03-01', '2027-05-02');
  begin perform public.bot_closed_days(wa, '2027-03-01', '2027-05-03'); raise exception 'FAIL: 63 days allowed';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.bot_closed_days(wa, '2027-03-02', '2027-03-01'); raise exception 'FAIL: backwards allowed';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.bot_closed_days(wa, null, '2027-03-01'); raise exception 'FAIL: no start allowed';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
reset role;

-- A reopened day is gone.
delete from public.closed_days where workspace_id = '10000000-0000-0000-0000-00000000000a' and day = '2027-03-10';
do $$ begin
  if exists (select 1 from public.bot_closed_days('10000000-0000-0000-0000-00000000000a', '2027-03-10', '2027-03-10'))
    then raise exception 'FAIL: a reopened day still shows'; end if;
end $$;

-- Browser roles cannot call it.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$ begin
  begin perform public.bot_closed_days('10000000-0000-0000-0000-00000000000a', '2027-03-01', '2027-03-31');
        raise exception 'FAIL: signed-in user called bot_closed_days';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform public.bot_closed_days('10000000-0000-0000-0000-00000000000a', '2027-03-01', '2027-03-31');
        raise exception 'FAIL: anon called bot_closed_days';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select 'PASS' as result;
rollback;

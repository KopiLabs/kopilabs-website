-- bot_platform_health_speed: platform_health() gives exactly the answer it gave before (compared with a copy of the old function, whole JSON),
-- takes the right last run, and the nightly clean-up also clears kopi-booking-invoices. Rolls back; "PASS" = all held.
-- It also prints the estimated cost of the "last run" lookup before and after, on 30,000 made-up runs (for information: nothing fails on it).
begin;
-- pg_cron waits these few seconds, so no real run lands in the middle
lock table cron.job_run_details in share row exclusive mode;

-- the function as it was in 20261224120000_platform_health.sql
create or replace function pg_temp.health_before() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  expected constant jsonb := '{"kopi-bot-tick":5,"kopi-bot-health":17,"kopi-booking-invoices":17,"kopi-bot-sweep":32,"kopi-bot-cron-cleanup":1560}';
  j text; stale_min int; job_row record; last_run record; probs jsonb := '[]'; jobs jsonb := '[]';
  bot_set boolean := false; ok_pings int := 0; bad_pings int := 0; worst text := 'ok';
begin
  for j, stale_min in select key, value::int from jsonb_each_text(expected) loop
    select * into job_row from cron.job where jobname = j;
    if not found then
      probs := probs || jsonb_build_object('level', 'fail', 'code', 'job_missing', 'job', j);
      continue;
    end if;
    select d.status, d.start_time into last_run from cron.job_run_details d where d.jobid = job_row.jobid order by d.start_time desc limit 1;
    jobs := jobs || jsonb_build_object('job', j, 'active', job_row.active, 'last_run', last_run.start_time, 'last_status', last_run.status);
    if not job_row.active then
      probs := probs || jsonb_build_object('level', 'fail', 'code', 'job_off', 'job', j);
    elsif last_run.start_time is null then
      -- never run yet: only a problem once it has had time to run
      null;
    elsif last_run.status = 'failed' then
      probs := probs || jsonb_build_object('level', 'fail', 'code', 'job_failed', 'job', j, 'at', last_run.start_time);
    elsif last_run.start_time < now() - make_interval(mins => stale_min) then
      probs := probs || jsonb_build_object('level', 'fail', 'code', 'job_stale', 'job', j, 'last_run', last_run.start_time);
    end if;
  end loop;

  select count(*) = 2 into bot_set from vault.decrypted_secrets where name in ('kopi_bot_base_url', 'kopi_bot_secret');
  if not bot_set then
    probs := probs || jsonb_build_object('level', 'warn', 'code', 'bot_not_configured');
  else
    select count(*) filter (where status_code between 200 and 299), count(*) filter (where status_code is null or status_code >= 400 or error_msg is not null)
      into ok_pings, bad_pings from net._http_response where created > now() - interval '15 minutes';
    if ok_pings = 0 and bad_pings >= 3 then
      probs := probs || jsonb_build_object('level', 'fail', 'code', 'bot_unreachable', 'failed_pings_15min', bad_pings);
    end if;
  end if;

  if exists (select 1 from jsonb_array_elements(probs) p where p->>'level' = 'fail') then worst := 'fail';
  elsif jsonb_array_length(probs) > 0 then worst := 'warn'; end if;
  return jsonb_build_object('status', worst, 'checked_at', now(), 'problems', probs, 'jobs', jobs);
end $$;

create function pg_temp.fail(msg text) returns void language plpgsql as $$ begin raise exception 'FAIL: %', msg; end $$;
create function pg_temp.codes(h jsonb) returns text language sql as $$
  select coalesce(string_agg((p->>'level')||' '||(p->>'code')||coalesce(':'||(p->>'job'), ''), ', ' order by p->>'code', p->>'job'), '')
  from jsonb_array_elements(h->'problems') p $$;
-- one run of a job; ts null = it never got a start time
create function pg_temp.run(id bigint, j text, ts timestamptz, st text default 'succeeded') returns void language sql as $$
  insert into cron.job_run_details(runid, jobid, database, username, command, status, start_time, end_time)
  select id, jobid, 'postgres', 'postgres', 'x', st, ts, ts from cron.job where jobname = j $$;
-- before and after agree on every field, and the answer is the expected one (two wrong answers could agree too)
create function pg_temp.same(what text, want_status text, want_codes text) returns void language plpgsql as $$
declare b jsonb := pg_temp.health_before(); a jsonb := public.platform_health(); begin
  if a is distinct from b then perform pg_temp.fail(what || ': before ' || b::text || ' after ' || a::text); end if;
  if a->>'status' <> want_status or pg_temp.codes(a) <> want_codes then perform pg_temp.fail(what || ': ' || a::text); end if;
end $$;

-- 0. who may call it, and how it runs, as before
do $$ declare f pg_proc; begin
  select * into f from pg_proc where oid = 'public.platform_health()'::regprocedure;
  if not f.prosecdef or f.proconfig is distinct from '{search_path=public}' or f.provolatile <> 'v' or f.prorettype <> 'jsonb'::regtype then
    perform pg_temp.fail('the function''s settings changed'); end if;
  if not has_function_privilege('service_role', f.oid, 'execute') or has_function_privilege('authenticated', f.oid, 'execute')
     or has_function_privilege('anon', f.oid, 'execute') then perform pg_temp.fail('the grants changed'); end if;
end $$;

-- everything fine: every job ran a moment ago, the bot is set up and answers
delete from cron.job_run_details;
delete from net._http_response;
delete from vault.secrets where name in ('kopi_bot_base_url', 'kopi_bot_secret');
do $$ begin perform pg_temp.same('no runs yet, bot not set up', 'warn', 'warn bot_not_configured'); end $$;
select vault.create_secret('https://bot.example.invalid', 'kopi_bot_base_url') is null, vault.create_secret('s3cret', 'kopi_bot_secret') is null;
insert into net._http_response(id, status_code, error_msg, created) values (9000001, 200, null, now());
select pg_temp.run(100 + n, j, now() - interval '1 minute')
  from unnest(array['kopi-bot-tick', 'kopi-bot-health', 'kopi-booking-invoices', 'kopi-bot-sweep', 'kopi-bot-cron-cleanup']) with ordinality x(j, n);

-- 1. the same answer before and after
do $$ begin perform pg_temp.same('all OK', 'ok', ''); end $$;

savepoint s;
select pg_temp.run(201, 'kopi-booking-invoices', now() - interval '10 seconds', 'failed');
do $$ begin perform pg_temp.same('a failed job', 'fail', 'fail job_failed:kopi-booking-invoices'); end $$;
select pg_temp.run(202, 'kopi-booking-invoices', now() - interval '5 seconds');
do $$ begin perform pg_temp.same('a later success clears it', 'ok', ''); end $$;
rollback to s;

update cron.job_run_details set start_time = now() - interval '20 minutes', end_time = now() - interval '20 minutes'
  where jobid = (select jobid from cron.job where jobname = 'kopi-bot-tick');
do $$ begin perform pg_temp.same('a late job', 'fail', 'fail job_stale:kopi-bot-tick'); end $$;
rollback to s;

delete from vault.secrets where name = 'kopi_bot_base_url';
do $$ begin perform pg_temp.same('a missing Vault setting', 'warn', 'warn bot_not_configured'); end $$;
rollback to s;

delete from net._http_response;
insert into net._http_response(id, status_code, error_msg, created) values (9000002, 500, null, now()), (9000003, null, 'timeout', now()), (9000004, 502, null, now());
do $$ begin perform pg_temp.same('all pings failed', 'fail', 'fail bot_unreachable'); end $$;
rollback to s;

select cron.alter_job((select jobid from cron.job where jobname = 'kopi-bot-sweep'), active := false);
select cron.unschedule('kopi-bot-health');
do $$ begin perform pg_temp.same('a job off and one missing', 'fail', 'fail job_missing:kopi-bot-health, fail job_off:kopi-bot-sweep'); end $$;
rollback to s;

-- 2. runids and start times out of order across jobs, rows stored in no order: each job still gets its own last run
delete from cron.job_run_details;
select pg_temp.run(700, 'kopi-bot-tick', now() - interval '1 minute');
select pg_temp.run(900, 'kopi-bot-sweep', now() - interval '9 minutes');
select pg_temp.run(300, 'kopi-bot-tick', now() - interval '3 minutes', 'failed');
select pg_temp.run(850, 'kopi-bot-cron-cleanup', now() - interval '20 hours');
select pg_temp.run(800, 'kopi-booking-invoices', now() - interval '6 minutes', 'failed');
select pg_temp.run(500, 'kopi-bot-tick', now() - interval '2 minutes', 'failed');
select pg_temp.run(200, 'kopi-booking-invoices', now() - interval '11 minutes');
select pg_temp.run(600, 'kopi-bot-health', now() - interval '4 minutes');
do $$ declare got text; begin
  perform pg_temp.same('out of order across jobs', 'fail', 'fail job_failed:kopi-booking-invoices');
  select string_agg((x->>'job') || ' ' || extract(epoch from now() - (x->>'last_run')::timestamptz)::int / 60 || ' ' || (x->>'last_status'), ', ' order by x->>'job')
    into got from jsonb_array_elements(public.platform_health()->'jobs') x;
  if got <> 'kopi-booking-invoices 6 failed, kopi-bot-cron-cleanup 1200 succeeded, kopi-bot-health 4 succeeded, kopi-bot-sweep 9 succeeded, kopi-bot-tick 1 succeeded' then
    perform pg_temp.fail('the wrong last run: ' || got); end if;
end $$;
rollback to s;

-- 3. the one difference, on purpose: a run a database restart cut off before it started has no start time (pg_cron marks it failed). The old
-- lookup put it first for good, so a job that later stopped was never reported. Now the newest run counts.
select pg_temp.run(50, 'kopi-bot-tick', null, 'failed');
update cron.job_run_details set start_time = now() - interval '20 minutes' where runid = 101;
do $$ begin
  if pg_temp.codes(pg_temp.health_before()) <> '' then perform pg_temp.fail('the old function did report it: change the comment'); end if;
  if pg_temp.codes(public.platform_health()) <> 'fail job_stale:kopi-bot-tick' then perform pg_temp.fail('a stopped job hidden by a cut-off run'); end if;
end $$;
rollback to s;

-- 4. the nightly clean-up: still one job, at the same time, switched on
delete from cron.job_run_details;
do $$ begin
  if (select count(*) from cron.job where jobname = 'kopi-bot-cron-cleanup' and schedule = '30 19 * * *' and active) <> 1 then
    perform pg_temp.fail('the clean-up job changed'); end if;
end $$;
select pg_temp.run(1, 'kopi-booking-invoices', now() - interval '8 days');
select pg_temp.run(2, 'kopi-booking-invoices', now() - interval '8 days', 'failed');
update cron.job_run_details set end_time = null where runid = 2;
select pg_temp.run(3, 'kopi-booking-invoices', now() - interval '6 days');
select pg_temp.run(4, 'kopi-bot-tick', now() - interval '8 days');
select pg_temp.run(5, 'kopi-bot-tick', now() - interval '6 days');
insert into cron.job_run_details(runid, jobid, database, username, command, status, start_time, end_time)
  values (6, 987654321, 'postgres', 'postgres', 'x', 'succeeded', now() - interval '30 days', now() - interval '30 days');
do $$ declare kept bigint[]; begin
  execute (select command from cron.job where jobname = 'kopi-bot-cron-cleanup');
  select array_agg(runid order by runid) into kept from cron.job_run_details;
  if kept is distinct from '{3,5,6}' then perform pg_temp.fail('the clean-up kept ' || coalesce(kept::text, 'nothing')); end if;
end $$;
rollback to s;

-- 5. for information: the estimated cost of one "last run" lookup on 30,000 runs, in about the live mix
delete from cron.job_run_details;
insert into cron.job_run_details(runid, jobid, database, username, command, status, return_message, start_time, end_time)
  select 30001 - g, j.jobid, 'postgres', 'postgres', j.command, 'succeeded', '1 row', now() - g * interval '20 seconds', now() - g * interval '20 seconds'
  from generate_series(1, 30000) g
  join cron.job j on j.jobname = case when g % 3700 = 0 then 'kopi-bot-cron-cleanup' when g % 26 = 0 then 'kopi-bot-sweep' when g % 13 = 0 then 'kopi-bot-health'
    when g % 9 = 0 then 'kopi-booking-invoices' when g % 2 = 0 then 'kopi-bot-handover' else 'kopi-bot-tick' end;
analyze cron.job_run_details;
create function pg_temp.cost(j text, sort text) returns numeric language plpgsql as $$ declare r json; begin
  execute format('explain (format json) select d.status, d.start_time from cron.job_run_details d where d.jobid = %s order by d.%I desc limit 1',
                 (select jobid from cron.job where jobname = j), sort) into r;
  return (r->0->'Plan'->>'Total Cost')::numeric;
end $$;
select format('cost, %s: before %s, after %s', j, pg_temp.cost(j, 'start_time'), pg_temp.cost(j, 'runid'))
  from unnest(array['kopi-bot-tick', 'kopi-bot-health', 'kopi-booking-invoices', 'kopi-bot-sweep', 'kopi-bot-cron-cleanup']) j;

select 'PASS';
rollback;

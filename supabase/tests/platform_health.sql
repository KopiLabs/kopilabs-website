-- platform_health: reports a failed, stalled, switched-off or missing scheduled job as "fail"; an unset bot as "warn"; a configured bot
-- that is not answering as "fail" (and not when at least one ping worked); healthy = no fail; service role only. Rolls back; "PASS" = all held.
begin;
create function pg_temp.codes() returns text language sql as $$
  select coalesce(string_agg((p->>'level')||' '||(p->>'code')||coalesce(':'||(p->>'job'), ''), ', ' order by p->>'code', p->>'job'), '')
  from jsonb_array_elements(public.platform_health()->'problems') p $$;
create function pg_temp.fail(msg text) returns void language plpgsql as $$ begin raise exception 'FAIL: %', msg; end $$;
-- a clean slate: no earlier runs, no bot secrets, no stored ping answers
delete from cron.job_run_details;
delete from vault.secrets where name in ('kopi_bot_base_url', 'kopi_bot_secret');
delete from net._http_response;

-- 1. nothing wrong: the only message is that the bot is not set up
do $$ declare h jsonb := public.platform_health(); begin
  if h->>'status' <> 'warn' or pg_temp.codes() <> 'warn bot_not_configured' then perform pg_temp.fail('clean state: ' || h::text); end if;
  if jsonb_array_length(h->'jobs') <> 5 then perform pg_temp.fail('expected five jobs listed'); end if;
end $$;

-- 2. latest run failed
savepoint s2;
insert into cron.job_run_details(runid, jobid, database, username, command, status, start_time, end_time)
  select 800001, jobid, 'postgres', 'postgres', command, 'failed', now(), now() from cron.job where jobname = 'kopi-booking-invoices';
do $$ begin
  if public.platform_health()->>'status' <> 'fail' or pg_temp.codes() not like '%fail job_failed:kopi-booking-invoices%' then perform pg_temp.fail('failed run not reported: ' || pg_temp.codes()); end if;
end $$;
-- ...and a later success clears it
insert into cron.job_run_details(runid, jobid, database, username, command, status, start_time, end_time)
  select 800002, jobid, 'postgres', 'postgres', command, 'succeeded', now() + interval '1 second', now() + interval '1 second' from cron.job where jobname = 'kopi-booking-invoices';
do $$ begin
  if pg_temp.codes() <> 'warn bot_not_configured' then perform pg_temp.fail('a later success did not clear the failure: ' || pg_temp.codes()); end if;
end $$;
rollback to s2;

-- 3. stalled: last run far too long ago (the every-minute job, 5 minutes allowed)
savepoint s3;
insert into cron.job_run_details(runid, jobid, database, username, command, status, start_time, end_time)
  select 800003, jobid, 'postgres', 'postgres', command, 'succeeded', now() - interval '20 minutes', now() - interval '20 minutes' from cron.job where jobname = 'kopi-bot-tick';
do $$ begin
  if pg_temp.codes() not like '%fail job_stale:kopi-bot-tick%' then perform pg_temp.fail('stalled job not reported: ' || pg_temp.codes()); end if;
end $$;
rollback to s3;
-- a recent run is fine
savepoint s3b;
insert into cron.job_run_details(runid, jobid, database, username, command, status, start_time, end_time)
  select 800004, jobid, 'postgres', 'postgres', command, 'succeeded', now() - interval '2 minutes', now() - interval '2 minutes' from cron.job where jobname = 'kopi-bot-tick';
do $$ begin
  if pg_temp.codes() <> 'warn bot_not_configured' then perform pg_temp.fail('a recent run was flagged: ' || pg_temp.codes()); end if;
end $$;
rollback to s3b;

-- 4. switched off, 5. missing
savepoint s4;
select cron.alter_job((select jobid from cron.job where jobname = 'kopi-bot-sweep'), active := false);
do $$ begin if pg_temp.codes() not like '%fail job_off:kopi-bot-sweep%' then perform pg_temp.fail('switched-off job not reported: ' || pg_temp.codes()); end if; end $$;
rollback to s4;
savepoint s5;
select cron.unschedule('kopi-bot-health');
do $$ begin if pg_temp.codes() not like '%fail job_missing:kopi-bot-health%' then perform pg_temp.fail('missing job not reported: ' || pg_temp.codes()); end if; end $$;
rollback to s5;

-- 6. bot configured: three failed pings and no good one = unreachable; one good ping = fine
savepoint s6;
select vault.create_secret('https://bot.example.invalid', 'kopi_bot_base_url');
select vault.create_secret('s3cret', 'kopi_bot_secret');
do $$ begin if pg_temp.codes() <> '' then perform pg_temp.fail('configured bot with no pings should be quiet: ' || pg_temp.codes()); end if; end $$;
insert into net._http_response(id, status_code, error_msg, created) values (9000001, 500, null, now()), (9000002, null, 'timeout', now()), (9000003, 502, null, now());
do $$ begin if pg_temp.codes() <> 'fail bot_unreachable' then perform pg_temp.fail('unreachable bot not reported: ' || pg_temp.codes()); end if; end $$;
insert into net._http_response(id, status_code, error_msg, created) values (9000004, 200, null, now());
do $$ begin if pg_temp.codes() <> '' then perform pg_temp.fail('a working ping should clear it: ' || pg_temp.codes()); end if; end $$;
rollback to s6;

-- 7. only the service role may ask
set local role authenticated;
do $$ begin begin perform public.platform_health(); raise exception 'FAIL: signed-in user can read platform health'; exception when insufficient_privilege then null; end; end $$;
set local role anon;
do $$ begin begin perform public.platform_health(); raise exception 'FAIL: anonymous can read platform health'; exception when insufficient_privilege then null; end; end $$;
reset role;
select 'PASS';
rollback;

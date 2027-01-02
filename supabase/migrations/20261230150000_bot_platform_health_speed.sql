-- platform_health() reads far less, and the nightly clean-up also covers kopi-booking-invoices.
--
-- Why: on 2 Jan 2027 platform_health() hit the 8-second time limit once (Postgres 57014) and was fine 5 minutes later. For each of its five
-- jobs it read and sorted the whole run history (about 30,000 rows): cron.job_run_details only has an index on runid.
--
-- 1. The "last run" lookup takes the highest runid instead of the latest start_time, so it can use that index. pg_cron gives a run its runid as
--    it starts it and never runs one job twice at the same time, so within a job the highest runid is the latest run. Nothing else in the
--    function changes: same answer, codes, security definer, search_path and grants.
-- 2. kopi-bot-cron-cleanup only cleared jobs named kopi-bot-%, so the history of kopi-booking-invoices (288 runs a day) was kept for ever.
--    Same job, same time, same 7 days; that one name is added.
--
-- The date in the file name is on purpose earlier than the day it was written: after the newest live migration (20261230100000) and before
-- 20261231100000, which is still in an open pull request, so neither ends up out of order.

create or replace function public.platform_health() returns jsonb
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
    select d.status, d.start_time into last_run from cron.job_run_details d where d.jobid = job_row.jobid order by d.runid desc limit 1;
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

revoke all on function public.platform_health() from public, anon, authenticated;
grant execute on function public.platform_health() to service_role;

-- cron.schedule with a name that exists changes that job; it doesn't add a second one.
select cron.schedule('kopi-bot-cron-cleanup', '30 19 * * *', $cron$delete from cron.job_run_details
  where jobid in (select jobid from cron.job where jobname like 'kopi-bot-%' or jobname = 'kopi-booking-invoices')
    and coalesce(end_time, start_time) < now() - interval '7 days'$cron$);

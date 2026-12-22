-- Platform health (go-live item 16): one function that says whether the scheduled jobs are really running, for the website's
-- /api/status page, which a free uptime monitor can watch and email about.
--
-- Problems it reports (level "fail" makes /api/status answer 503; "warn" is shown but answers 200):
--   fail  job_missing    an expected job is not scheduled
--   fail  job_off        an expected job is switched off
--   fail  job_failed     the job's latest run failed
--   fail  job_stale      the job has not run for far longer than its schedule
--   fail  bot_unreachable  the bot is configured but its last pings all failed
--   warn  bot_not_configured  the bot's address or secret is not stored, so the bot's timer jobs do nothing (expected until the bot is hosted)
-- Only job names, times and codes come back: no customer data. Service role only (the website calls it with its server key).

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

revoke all on function public.platform_health() from public, anon, authenticated;
grant execute on function public.platform_health() to service_role;

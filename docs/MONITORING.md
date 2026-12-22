# Monitoring: is the platform working?

`GET /api/status` on the website answers one question: are the database and the scheduled jobs running? It returns JSON and an HTTP code:

| Code | Meaning |
|---|---|
| `200` `{"status":"ok"}` | everything fine |
| `200` `{"status":"warn", ...}` | something worth knowing but not broken, for example `bot_not_configured` (the bot's address and secret are not stored yet, so the bot's timers do nothing; expected until the bot is hosted) |
| `503` `{"status":"fail", ...}` | a real problem: see the codes below |

Codes (each with the job name where it applies): `job_missing`, `job_off`, `job_failed` (latest run failed), `job_stale` (has not run for much longer than its schedule), `bot_unreachable` (the bot is configured but its last pings all failed), `database_unreachable` (the website cannot reach the database). Nothing about customers is returned, only job names, times and codes.

The five jobs it watches: `kopi-bot-tick` (every minute), `kopi-bot-health` and `kopi-booking-invoices` (every 5 minutes), `kopi-bot-sweep` (every 10 minutes), `kopi-bot-cron-cleanup` (daily).

## Turn it into an email alert (free, 5 minutes, needs you)

1. Make a free account at an uptime monitor (UptimeRobot's free plan checks every 5 minutes and emails you).
2. Add a monitor: type **HTTP(s)**, URL `https://<our site>/api/status`, interval 5 minutes, alert contact: the company email.
3. Optional: also add the keyword check `"status":"fail"` as "alert when this word exists", so a `warn` never wakes anyone.
4. Use the permanent address once the domain is chosen (go-live item 1) and update the monitor.

Until the monitor exists, look at the page by hand now and then.

## Behind it

Database function `platform_health()` (service role only) reads `cron.job`, `cron.job_run_details`, the stored bot secrets and the bot's recent ping answers (`net._http_response`). Test: `supabase/tests/platform_health.sql`.
Note for the bot: the bot's timer jobs only *send a request* to the bot's address, so a job showing "succeeded" is not proof the bot answered; that is why the check also looks at the stored answers.

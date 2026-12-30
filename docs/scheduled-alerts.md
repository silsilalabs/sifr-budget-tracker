# Bill and budget alerts

Settings > Notifications offers five alerts. Since the move to Supabase they are sent by
the `scheduled-alerts` Edge Function, which a database job calls every hour. It works on
the Free plan: pg_cron, pg_net and Vault are all included.

| Alert | When |
| --- | --- |
| Upcoming bill due | The next unrecorded occurrence of each schedule, within the chosen number of days. Income schedules say "Income expected". |
| Overdue recurring occurrence | The latest unrecorded occurrence of each schedule from the last 30 days. Recording or matching it stops it. |
| Monthly budget reaches 80% | A budget that has used 80% or more this month. |
| Monthly budget exceeds 100% | A budget that is over its limit this month (it replaces the 80% alert when both are on). |
| Weekly summary digest | On the chosen day: spending, income, bills due in the next 7 days, items not recorded and budgets near their limit. |

Alerts look at your own money, as the Budgets page counts it in the "me" workspace: your
accounts without off-budget ones, without the part of an expense you shared into a
household, and your own budgets (household budgets aren't included yet). Amounts are in
your reporting currency; other currencies use the same exchange rates as the app.

Each alert is sent once (logged in `qadr_notification_log` per person, channel and key; browsers get a second `webpush` row that is released when no browser got it, so the next hour retries),
and only between 8 AM and 10 PM in the time zone chosen in Settings. Something that
becomes due at night arrives at 8 AM.

## Channels

- **Email** needs the `SMTP_*` secrets that `notify-test` uses. A failed email is tried
  again the next hour.
- **Web Push** needs the `VAPID_*` secrets that `push-test` uses.
- **Android** can't receive Web Push. Push alerts are kept in the log with their text, and
  the app checks for new ones about every 30 minutes while it is signed in
  (`BillsBudgetAlertsWorker`), shown in the "Bills & budget alerts" notification channel.
  This needs an app build that includes the worker.

## Turning it on

1. Run `supabase/migrations/20270101000200_scheduled_alerts.sql` in the SQL editor.
2. From the repository's root, run `supabase functions deploy scheduled-alerts`. It imports
   code from `src/`, so it must be deployed from a full checkout. `verify_jwt = false`
   comes from `supabase/config.toml`.
3. Run `supabase/setup/scheduled_alerts_cron.sql` in the SQL editor, with the project's
   reference filled in. It turns on pg_cron and pg_net, makes the job's secret in Vault,
   and schedules the job at five past every hour.

To check it ran: `select * from cron.job_run_details order by start_time desc limit 5;`
for the job, and `select id, status_code, content from net._http_response order by created desc limit 5;`
for the function's answer (`{"ok":true,...}` with counts).

## Turning it off

`select cron.unschedule('sifr-scheduled-alerts');` stops every alert. People can also
switch each alert or channel off in Settings.

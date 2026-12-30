-- Hourly job for bill and budget alerts (docs/scheduled-alerts.md). Run it once in the
-- Supabase SQL editor after the 20270101000200_scheduled_alerts.sql migration and after
-- deploying the scheduled-alerts Edge Function. Works on the Free plan.
--
-- Replace <project-ref> with the project's reference (Project Settings > General). The
-- secret is made here and only kept in Vault: the job sends it, and the function checks it
-- against Vault, so there is nothing to copy anywhere.
--
-- Safe to run again: it replaces the job and keeps the secret.
-- To stop the alerts: select cron.unschedule('sifr-scheduled-alerts');

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'sifr_alerts_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'sifr_alerts_secret',
      'Sent by the hourly scheduled-alerts job');
  end if;
  if exists (select 1 from vault.secrets where name = 'sifr_project_url') then
    perform vault.update_secret((select id from vault.secrets where name = 'sifr_project_url'),
      'https://<project-ref>.supabase.co');
  else
    perform vault.create_secret('https://<project-ref>.supabase.co', 'sifr_project_url',
      'Where the scheduled-alerts job sends its request');
  end if;
end $$;

select cron.unschedule(jobid) from cron.job where jobname = 'sifr-scheduled-alerts';

-- Five past every hour. Each person's alerts wait for 8 AM to 10 PM in their time zone.
select cron.schedule('sifr-scheduled-alerts', '5 * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'sifr_project_url')
           || '/functions/v1/scheduled-alerts',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-alerts-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'sifr_alerts_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000);
$job$);

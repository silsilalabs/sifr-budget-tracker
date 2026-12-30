-- Scheduled alerts: what the scheduled-alerts Edge Function reads to send the bill and
-- budget alerts chosen in Settings > Notifications (upcoming and overdue recurring items,
-- budgets at 80% and over 100%, the weekly summary).
--
-- 1. qadr_notification_log gets a body, so the Android app can show a push alert as a
--    phone notification (its WebView can't receive Web Push). People already read their
--    own log rows; nothing new is readable by anyone else.
-- 2. Service-role-only functions: who has alerts on, one person's own data for the
--    figures, and a check of the hourly job's secret. They skip row level security, so
--    each one takes the person's id and keeps to what that person may see.
--
-- The hourly job itself (pg_cron and pg_net) is set up by
-- supabase/setup/scheduled_alerts_cron.sql, since it holds the project's address.
-- Additive only.
--
-- Rollback (after removing the cron job):
--   drop function if exists public.qadr_alerts_users(), public.qadr_alerts_snapshot(uuid, date),
--     public.qadr_alerts_secret_matches(text);
--   alter table public.qadr_notification_log drop column if exists body;

begin;

alter table public.qadr_notification_log add column if not exists body text;

create index if not exists qadr_notification_log_user_created_idx
  on public.qadr_notification_log using btree (user_id, created);

-- People with at least one channel and one alert switched on, with their email address.
create or replace function public.qadr_alerts_users()
 returns jsonb language sql stable security definer set search_path to ''
as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
      'user_id', p.user_id, 'email', u.email,
      'email_enabled', p.email_enabled,
      'upcoming_bill_enabled', p.upcoming_bill_enabled, 'upcoming_bill_days', p.upcoming_bill_days,
      'overdue_enabled', p.overdue_enabled,
      'budget_80_enabled', p.budget_80_enabled, 'budget_100_enabled', p.budget_100_enabled,
      'weekly_digest_enabled', p.weekly_digest_enabled, 'digest_day', p.digest_day,
      'timezone', p.timezone, 'channels', p.channels) order by p.user_id), '[]')
    from public.qadr_notification_prefs p
    join auth.users u on u.id = p.user_id
   where (p.email_enabled or coalesce(p.channels->>'push', '') = 'true')
     and (p.upcoming_bill_enabled or p.overdue_enabled or p.budget_80_enabled
          or p.budget_100_enabled or p.weekly_digest_enabled);
$function$;

-- One person's own data for the alerts: their accounts, the categories they can see,
-- their own budgets (not a household's), their recurring schedules and the transactions
-- on their accounts from p_from (earlier when a budget carries leftovers over), plus the
-- ones their recurring items are matched to. Payees and notes are never here.
create or replace function public.qadr_alerts_snapshot(p_user uuid, p_from date)
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
declare
  acc uuid[];
  since date := p_from;
  carry date;
begin
  select coalesce(array_agg(a.id), '{}') into acc from public.qadr_accounts a where a.user_id = p_user;
  select min(to_date(b.start_month || '-01', 'YYYY-MM-DD')) into carry
    from public.qadr_budgets b
   where b.user_id = p_user and b.household_id is null and b.rollover
     and b.start_month ~ '^\d{4}-\d{2}$';
  if carry is not null and carry < since then since := greatest(carry, p_from - 3650); end if;
  return jsonb_build_object(
    'currency', coalesce((select s.reporting_currency from public.qadr_user_settings s where s.user_id = p_user), 'AED'),
    'accounts', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', a.id, 'user_id', a.user_id, 'name', a.name, 'type', a.type, 'currency', a.currency,
        'opening_balance', a.opening_balance, 'opening_date', a.opening_date, 'off_budget', a.off_budget,
        'is_loan', a.is_loan, 'household_id', a.household_id, 'household_owned', a.household_owned)
        order by a.name, a.id), '[]')
      from public.qadr_accounts a where a.id = any(acc)),
    'categories', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'user_id', c.user_id, 'name', c.name, 'household_id', c.household_id,
        'household_owned', c.household_owned)), '[]')
      from public.qadr_categories c
     where c.user_id = p_user or exists (
       select 1 from public.qadr_household_members m
        where m.household_id = c.household_id and m.user_id = p_user and m.status = 'active')),
    'budgets', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', b.id, 'category_id', b.category_id, 'amount', b.amount, 'start_month', b.start_month,
        'end_month', b.end_month, 'household_id', b.household_id, 'rollover', b.rollover)), '[]')
      from public.qadr_budgets b where b.user_id = p_user and b.household_id is null),
    'recurring', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'name', r.name, 'type', r.type, 'amount', r.amount, 'currency', r.currency,
        'amount_type', r.amount_type, 'account_id', r.account_id, 'to_account_id', r.to_account_id,
        'category_id', r.category_id, 'frequency', r.frequency, 'start_date', r.start_date,
        'end_date', r.end_date, 'status', r.status, 'notes', '')), '[]')
      from public.qadr_recurring r where r.user_id = p_user and r.status = 'active'),
    'recurring_occurrences', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', o.id, 'recurring_id', o.recurring_id, 'occurrence_date', o.occurrence_date,
        'transaction_id', o.transaction_id)), '[]')
      from public.qadr_recurring_occurrences o
     where o.user_id = p_user and o.occurrence_date >= p_from - 400),
    'transactions', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'type', t.type, 'amount', t.amount, 'to_amount', t.to_amount,
        'account_id', t.account_id, 'to_account_id', t.to_account_id, 'category_id', t.category_id,
        'date', t.date, 'payee', '', 'notes', '', 'tags', '[]'::jsonb, 'fx_status', t.fx_status,
        'splits', (select coalesce(jsonb_agg(jsonb_build_object(
            'category_id', s->'category_id', 'amount', s->'amount')), '[]')
          from jsonb_array_elements(case when jsonb_typeof(t.splits) = 'array' then t.splits else '[]' end) s),
        'share_household_id', t.share_household_id, 'share_amount', t.share_amount)), '[]')
      from public.qadr_transactions t
     where (t.account_id = any(acc) or t.to_account_id = any(acc))
       and (t.date >= since or t.id in (
         select o.transaction_id from public.qadr_recurring_occurrences o
          where o.user_id = p_user and o.occurrence_date >= p_from - 400 and o.transaction_id is not null))));
end $function$;

-- Whether a request carries the hourly job's secret, kept in Vault as sifr_alerts_secret
-- (supabase/setup/scheduled_alerts_cron.sql makes it). False when it isn't set up.
create or replace function public.qadr_alerts_secret_matches(p_secret text)
 returns boolean language plpgsql stable security definer set search_path to ''
as $function$
declare want text;
begin
  if coalesce(p_secret, '') = '' or to_regclass('vault.decrypted_secrets') is null then return false; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1'
    into want using 'sifr_alerts_secret';
  return want is not null and length(want) >= 32
     and extensions.digest(want, 'sha256') = extensions.digest(p_secret, 'sha256');
end $function$;

revoke execute on function public.qadr_alerts_users() from public, anon, authenticated;
revoke execute on function public.qadr_alerts_snapshot(uuid, date) from public, anon, authenticated;
revoke execute on function public.qadr_alerts_secret_matches(text) from public, anon, authenticated;
grant execute on function public.qadr_alerts_users() to service_role;
grant execute on function public.qadr_alerts_snapshot(uuid, date) to service_role;
grant execute on function public.qadr_alerts_secret_matches(text) to service_role;

-- Record this change in the database's migration list (docs/database-changes.md).
insert into supabase_migrations.schema_migrations (version, name) values ('20270101000200', 'scheduled_alerts') on conflict (version) do nothing;

commit;

notify pgrst, 'reload schema';

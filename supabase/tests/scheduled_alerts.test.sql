-- Scheduled alerts: only the service role can read what the alerts are worked out from,
-- each read stays with the person it is asked for, and the log keeps the push text.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(q text, what text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then raise notice 'ok: % (%)', what, sqlerrm; return; end;
     raise exception 'FAILED: % (no error)', what; end $$;
create or replace function pg_temp.ids(j jsonb) returns text language sql as
  $$ select coalesce(string_agg(right(x->>'id', 2), ',' order by x->>'id'), '') from jsonb_array_elements(j) x $$;
grant execute on all functions in schema pg_temp to authenticated, service_role;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test');

set role authenticated;
-- A and B share a home; B adds a budget and schedule of their own.
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000001', 'Home');
create temp table codes as select (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code' as code;
grant all on codes to authenticated;
insert into public.qadr_accounts (id, name, currency) values ('20000000-0000-0000-0000-0000000000a1', 'A bank', 'AED');
insert into public.qadr_categories (id, name) values ('40000000-0000-0000-0000-0000000000a1', 'Food');
insert into public.qadr_categories (id, name, household_id) values
  ('40000000-0000-0000-0000-0000000000a2', 'Groceries', '10000000-0000-0000-0000-000000000001');
insert into public.qadr_budgets (id, category_id, amount, start_month) values
  ('60000000-0000-0000-0000-0000000000a1', '40000000-0000-0000-0000-0000000000a1', 1000, '2026-01');
insert into public.qadr_budgets (id, category_id, amount, start_month, household_id) values
  ('60000000-0000-0000-0000-0000000000a2', '40000000-0000-0000-0000-0000000000a2', 1000, '2026-01', '10000000-0000-0000-0000-000000000001');
insert into public.qadr_recurring (id, name, amount, account_id, start_date) values
  ('70000000-0000-0000-0000-0000000000a1', 'Rent', 5000, '20000000-0000-0000-0000-0000000000a1', '2026-01-17');
insert into public.qadr_transactions (id, type, amount, account_id, category_id, date, payee, notes) values
  ('30000000-0000-0000-0000-0000000000a1', 'expense', 500, '20000000-0000-0000-0000-0000000000a1', '40000000-0000-0000-0000-0000000000a1', '2026-03-02', 'Shop', 'private note'),
  ('30000000-0000-0000-0000-0000000000a2', 'expense', 5000, '20000000-0000-0000-0000-0000000000a1', null, '2025-06-17', 'Landlord', ''),
  ('30000000-0000-0000-0000-0000000000a3', 'expense', 100, '20000000-0000-0000-0000-0000000000a1', null, '2025-06-18', 'Old', '');
insert into public.qadr_recurring_occurrences (recurring_id, occurrence_date, transaction_id) values
  ('70000000-0000-0000-0000-0000000000a1', '2025-06-17', '30000000-0000-0000-0000-0000000000a2');
insert into public.qadr_notification_prefs (email_enabled, budget_80_enabled) values (true, true);

select pg_temp.as_user('0b');
select public.qadr_household_join((select code from codes));
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000b1', 'B bank');
insert into public.qadr_categories (id, name) values ('40000000-0000-0000-0000-0000000000b1', 'Fun');
insert into public.qadr_budgets (id, category_id, amount, start_month) values
  ('60000000-0000-0000-0000-0000000000b1', '40000000-0000-0000-0000-0000000000b1', 1000, '2026-01');
insert into public.qadr_transactions (id, type, amount, account_id, date, payee) values
  ('30000000-0000-0000-0000-0000000000b1', 'expense', 700, '20000000-0000-0000-0000-0000000000b1', '2026-03-01', 'B shop');
-- Push on, but no alert switched on: nothing to send.
insert into public.qadr_notification_prefs (channels) values ('{"push": true}');

select pg_temp.fails($$select public.qadr_alerts_users()$$, 'signed-in people can''t list who has alerts');
select pg_temp.fails($$select public.qadr_alerts_snapshot(auth.uid(), '2026-02-01')$$, 'or read the alert data');
select pg_temp.fails($$select public.qadr_alerts_secret_matches('x')$$, 'or check the secret');

set role service_role;
select pg_temp.expect((select jsonb_array_length(j) = 1 and j->0->>'email' = 'a@example.test' and j->0->>'timezone' = 'Asia/Dubai'
    from (select public.qadr_alerts_users() j) s), 'only people with a channel and an alert on are listed');
create temp table snap as select public.qadr_alerts_snapshot('00000000-0000-0000-0000-00000000000a', '2026-02-01') j;
select pg_temp.expect((select pg_temp.ids(j->'accounts') = 'a1' from snap), 'only A''s own accounts');
select pg_temp.expect((select pg_temp.ids(j->'categories') = 'a1,a2' from snap), 'categories A can see, not B''s own');
select pg_temp.expect((select pg_temp.ids(j->'budgets') = 'a1' from snap), 'A''s own budgets, not the household''s or B''s');
select pg_temp.expect((select pg_temp.ids(j->'recurring') = 'a1' from snap), 'A''s schedules');
select pg_temp.expect((select pg_temp.ids(j->'transactions') = 'a1,a2' from snap),
  'transactions from the start date, plus the one a recurring item is matched to');
select pg_temp.expect((select not (j::text like '%private note%' or j::text like '%Shop%' or j::text like '%Landlord%') from snap),
  'payees and notes never leave the database');
select pg_temp.expect((select j->>'currency' = 'AED' from snap), 'the reporting currency comes along');

update public.qadr_budgets set rollover = true where id = '60000000-0000-0000-0000-0000000000a1';
update public.qadr_budgets set start_month = '2025-06' where id = '60000000-0000-0000-0000-0000000000a1';
select pg_temp.expect((select pg_temp.ids(j->'transactions') = 'a1,a2,a3'
    from (select public.qadr_alerts_snapshot('00000000-0000-0000-0000-00000000000a', '2026-02-01') j) s),
  'a budget that carries leftovers over reaches back to its start');

select pg_temp.expect(public.qadr_alerts_secret_matches('anything') = false, 'without Vault no request is allowed');
select pg_temp.expect(public.qadr_alerts_secret_matches('') = false, 'nor an empty secret');

insert into public.qadr_notification_log (user_id, dedup_key, channel, event_type, period_key, subject, body) values
  ('00000000-0000-0000-0000-00000000000a', 'push:budget_80:x:2026-03', 'push', 'budget_80', '2026-03', 'Budget almost used', 'Food has used 80%');
select pg_temp.fails($$insert into public.qadr_notification_log (user_id, dedup_key, channel) values
  ('00000000-0000-0000-0000-00000000000a', 'push:budget_80:x:2026-03', 'push')$$, 'the same alert can''t be claimed twice');
set role authenticated;
select pg_temp.as_user('0a');
select pg_temp.expect((select body = 'Food has used 80%' from public.qadr_notification_log), 'A reads the push text for their phone');
select pg_temp.as_user('0b');
select pg_temp.expect((select count(*) = 0 from public.qadr_notification_log), 'B doesn''t see A''s alerts');
reset role;
select 'PASSED';

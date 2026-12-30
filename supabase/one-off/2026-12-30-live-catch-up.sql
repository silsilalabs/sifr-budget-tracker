-- Sifr: catch the live database up with the repo (2026-12-30).
-- Paste all of this into the Supabase SQL editor and run it once.
-- Part 1 records the 52 changes that were checked and are already live.
-- Part 2 applies the 3 changes that never reached the live database.
-- Afterwards, run supabase/migration-status.sql: it should say all 55 are applied.

-- Part 1: record what is already live (changes nothing else).
insert into supabase_migrations.schema_migrations (version, name) values
  ('20261207000000', 'baseline'),
  ('20261207000100', 'user_profile'),
  ('20261207000200', 'fix_guards_grants_fx'),
  ('20261207000300', 'onboarding_state'),
  ('20261208000000', 'account_off_budget'),
  ('20261210000000', 'household_roles'),
  ('20261210000100', 'household_accounts'),
  ('20261210000200', 'shared_expenses'),
  ('20261211000000', 'sort_order'),
  ('20261211000100', 'recurring_transfer_schedules'),
  ('20261211000300', 'account_loan_classification'),
  ('20261212000300', 'household_owned_category_storage'),
  ('20261212000400', 'owned_category_capability'),
  ('20261212000500', 'assign_owned_category_to_household_expense'),
  ('20261212000600', 'household_owned_budget_storage'),
  ('20261212000700', 'account_name_integrity'),
  ('20261212000800', 'household_owned_budget_capability'),
  ('20261212000900', 'owned_household_allowlist'),
  ('20261212001000', 'personal_card_household_attribution'),
  ('20261213000000', 'net_worth_loan_planning'),
  ('20261214000000', 'auto_enroll_household_workspaces'),
  ('20261215000100', 'fix_net_worth_planning_timestamps'),
  ('20261215000200', 'workspace_item_moves'),
  ('20261215000300', 'guard_loan_expense_history'),
  ('20261217000100', 'goal_funding_plans'),
  ('20261217000200', 'import_batches'),
  ('20261218000100', 'household_expense_shares'),
  ('20261218000200', 'household_invite_privacy'),
  ('20261218000300', 'household_balances'),
  ('20261218000400', 'household_leave_with_balance'),
  ('20261218000500', 'household_expense_participants'),
  ('20261218000600', 'household_settle_up_rules'),
  ('20261218000700', 'household_delete_safeguard'),
  ('20261218000800', 'remove_household_pilot_switches'),
  ('20261218000900', 'workspace_row_locks'),
  ('20261218001000', 'household_activity'),
  ('20261218001100', 'category_name_integrity'),
  ('20261219000100', 'category_moves_with_links'),
  ('20261219000200', 'category_moves_merge'),
  ('20261219000300', 'owned_budget_delete_and_order'),
  ('20261220000100', 'database_advisor_fixes'),
  ('20261221000100', 'net_worth_metal_holdings'),
  ('20261222000100', 'zewar_link'),
  ('20261223000100', 'net_worth_item_inclusion'),
  ('20261224000100', 'household_settle_from_transfer'),
  ('20261225000100', 'recurring_schedules_move_accounts'),
  ('20261226000100', 'main_currency_defaults'),
  ('20261228000100', 'offline_sync'),
  ('20261229000100', 'budget_rollover'),
  ('20261230000100', 'api_keys'),
  ('20261231000100', 'rules_household_categories'),
  ('20270101000100', 'zewar_investments')
on conflict (version) do nothing;

-- Part 2: 20261216000100_audit_security_hardening.sql
-- Security audit hardening.
-- 1. qadr_update_transactions used the pre-household rule (author OR can edit
--    the source account), so a former member could still change rows they wrote
--    on a household account, and an editor could rewrite another member's
--    Joint -> private card transfer. Use the same rule as the tx_update policy,
--    before and after the change.
-- 2. Push subscription endpoints must look like a public HTTPS push service, so
--    the push-test function can't be pointed at internal hosts.
-- 3. Drop table privileges the API roles never need.
begin;

create or replace function public.qadr_update_transactions(rows jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare uid uuid := public.qadr_uid(); v jsonb; t public.qadr_transactions; out jsonb := '[]';
begin
  if jsonb_typeof($1) <> 'array' then raise exception 'rows must be an array' using errcode = '22023'; end if;
  for v in select value from jsonb_array_elements($1) loop
    select * into t from public.qadr_transactions x where x.id = (v->>'id')::uuid for update;
    if not found then raise exception 'Transaction not found.' using errcode = 'P0002'; end if;
    if not public.qadr_can_edit_transaction(t.id) then
      raise exception 'This record belongs to another user.' using errcode = '42501'; end if;
    update public.qadr_transactions x set
      type = coalesce(v->>'type', x.type),
      amount = coalesce((v->>'amount')::bigint, x.amount),
      account_id = coalesce(nullif(v->>'account_id','')::uuid, x.account_id),
      to_account_id = case when v ? 'to_account_id' then nullif(v->>'to_account_id','')::uuid else x.to_account_id end,
      category_id = case when v ? 'category_id' then nullif(v->>'category_id','')::uuid else x.category_id end,
      date = coalesce(nullif(v->>'date','')::date, x.date),
      payee = coalesce(v->>'payee', x.payee),
      notes = coalesce(v->>'notes', x.notes),
      tags = coalesce(v->'tags', x.tags),
      splits = coalesce(v->'splits', x.splits)
    where x.id = t.id returning * into t;
    -- Same as the policy's WITH CHECK: can't move a row onto accounts you can't edit.
    if not public.qadr_can_edit_transaction(t.id) then
      raise exception 'This record belongs to another user.' using errcode = '42501'; end if;
    out := out || jsonb_build_array(to_jsonb(t));
  end loop;
  return out;
end $function$;
revoke execute on function public.qadr_update_transactions(jsonb) from public, anon;
grant execute on function public.qadr_update_transactions(jsonb) to authenticated;

-- HTTPS, a DNS name with an alphabetic top-level label (so no IPv4/IPv6
-- literals), no userinfo, optional port, printable ASCII path, and no
-- local-only names. NOT VALID: existing rows are left alone (push-test also
-- checks every endpoint before sending), new and changed rows are checked.
alter table public.qadr_push_subscriptions drop constraint if exists qadr_push_subscriptions_endpoint_check;
alter table public.qadr_push_subscriptions add constraint qadr_push_subscriptions_endpoint_check check (
  length(endpoint) <= 2048
  and endpoint ~ '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[!-~]*)?$'
  and lower(substring(endpoint from '^https://([^/:]+)')) ~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$'
  and lower(substring(endpoint from '^https://([^/:]+)')) !~ '(^|\.)(localhost|local|internal|localdomain|home\.arpa|in-addr\.arpa|ip6\.arpa)$'
) not valid;

-- Table privileges: anon gets nothing; authenticated never needs TRUNCATE,
-- TRIGGER or REFERENCES; the FX cache is written only by the fx-rate function
-- (service_role). service_role grants are untouched.
do $$
declare r record;
begin
  for r in select c.relname from pg_class c
           where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
             and c.relname like 'qadr\_%' loop
    execute format('revoke all on table public.%I from anon', r.relname);
    execute format('revoke truncate, trigger, references on table public.%I from authenticated', r.relname);
  end loop;
end $$;
revoke insert, update, delete on table public.qadr_fx_rates from authenticated;
grant select on table public.qadr_fx_rates to authenticated;

-- Record this change in the database's migration list (docs/database-changes.md).
insert into supabase_migrations.schema_migrations (version, name) values ('20261216000100', 'audit_security_hardening') on conflict (version) do nothing;

commit;

-- Part 2: 20261227000100_household_currency_change.sql
-- Household owners can change the household's currency.
-- Shared expenses and settle-ups keep the currency they were recorded in, and
-- balances already convert them to the household's currency. Budgets the
-- household owns are converted at the rate the owner saw and confirmed; with
-- no rate, a household that owns budgets keeps its currency.
begin;

-- The owned-budget guard lets one household through when this function
-- changes its currency in the same transaction.
create or replace function public.qadr_guard_owned_budget_house_currency()
returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  if new.currency is distinct from old.currency
    and not public.qadr_consume_workspace_move('household_currency', old.id, null, old.id, true)
    and exists (
      select 1 from public.qadr_budgets b where b.household_owned and b.household_id = old.id
    )
  then
    raise exception 'Cannot change a household currency while its owned budgets exist.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function public.qadr_set_household_currency(
  p_household_id uuid, p_from text, p_to text, p_rate numeric default null
)
returns public.qadr_households language plpgsql security definer set search_path to ''
as $$
declare
  h public.qadr_households;
  from_code text := upper(btrim(coalesce(p_from, '')));
  to_code text := upper(btrim(coalesce(p_to, '')));
  factor numeric;
  too_big boolean;
begin
  if not public.qadr_is_household_owner(p_household_id) then
    raise exception 'Only household owners can change its currency.' using errcode = '42501';
  end if;
  if to_code !~ '^[A-Z]{3}$' then
    raise exception 'Pick a currency for the household.' using errcode = '22023';
  end if;
  select * into h from public.qadr_households x where x.id = p_household_id for update;
  if not found then
    raise exception 'Household not found.' using errcode = 'P0002';
  end if;
  -- The owner confirmed a change from the currency they saw.
  if h.currency is distinct from from_code then
    raise exception 'The household currency changed. Reload and try again.' using errcode = '23514';
  end if;
  if to_code = h.currency then
    return h;
  end if;

  if exists (select 1 from public.qadr_budgets b where b.household_owned and b.household_id = h.id) then
    if p_rate is null or p_rate <= 0 then
      raise exception 'No exchange rate is available to convert this household''s budgets. Try again later.' using errcode = '22023';
    end if;
    -- Budgets are in minor units, so allow for currencies with 0, 2 or 3 decimals.
    factor := p_rate * power(10::numeric,
      public.qadr_currency_exponent(to_code) - public.qadr_currency_exponent(h.currency));
    select bool_or(round(b.amount * factor) > 100000000000) into too_big
      from public.qadr_budgets b where b.household_owned and b.household_id = h.id;
    if too_big then
      raise exception 'A budget would be too large in %. Lower it first.', to_code using errcode = '22003';
    end if;
    update public.qadr_budgets b set amount = round(b.amount * factor)::bigint
     where b.household_owned and b.household_id = h.id;
    insert into qadr_workspace_moves.permits values
      (txid_current(), 'household_currency', h.id, null, h.id, true);
  end if;

  update public.qadr_households x set currency = to_code where x.id = h.id returning * into h;
  -- Drop an unused permit so it can't outlive this change.
  perform public.qadr_consume_workspace_move('household_currency', h.id, null, h.id, true);
  return h;
end;
$$;

revoke all on function public.qadr_set_household_currency(uuid, text, text, numeric) from public, anon, authenticated, service_role;
grant execute on function public.qadr_set_household_currency(uuid, text, text, numeric) to authenticated;
revoke all on function public.qadr_guard_owned_budget_house_currency() from public, anon, authenticated, service_role;

-- Record this change in the database's migration list (docs/database-changes.md).
insert into supabase_migrations.schema_migrations (version, name) values ('20261227000100', 'household_currency_change') on conflict (version) do nothing;

commit;

-- Part 2: 20261229000200_trigger_function_grants.sql
-- The currency-default trigger functions from 20261226000100 kept Supabase's
-- default EXECUTE grants for anon and authenticated, so both were reachable as
-- /rest/v1/rpc endpoints (Supabase advisor 0028 and 0029). Triggers don't need
-- EXECUTE on their function, so inserts keep working without the grants.
revoke execute on function public.qadr_default_account_currency() from anon, authenticated;
revoke execute on function public.qadr_default_household_currency() from anon, authenticated;

-- Record this change in the database's migration list (docs/database-changes.md).
insert into supabase_migrations.schema_migrations (version, name) values ('20261229000200', 'trigger_function_grants') on conflict (version) do nothing;

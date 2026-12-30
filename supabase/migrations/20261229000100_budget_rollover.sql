-- Budget rollover: an opt-in switch per budget that carries what is left of
-- each month's limit (or the amount overspent) into the next month. Off for
-- every existing budget, so nothing changes until someone turns it on. The
-- app works out the carried amounts; the database only stores the switch.
-- Safe to run more than once; inherits the existing RLS policies.

begin;

alter table public.qadr_budgets
  add column if not exists rollover boolean not null default false;

-- Record this change in the database's migration list (docs/database-changes.md).
insert into supabase_migrations.schema_migrations (version, name) values ('20261229000100', 'budget_rollover') on conflict (version) do nothing;

commit;

-- Ask the API to see the new column straight away.
notify pgrst, 'reload schema';

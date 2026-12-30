-- Per-user onboarding walkthrough state stored as nullable jsonb on qadr_user_settings.
-- Safe, idempotent migration; inherits existing owner RLS policies on public.qadr_user_settings.

begin;

alter table public.qadr_user_settings
  add column if not exists onboarding jsonb;

-- Record this change in the database's migration list (docs/database-changes.md).
insert into supabase_migrations.schema_migrations (version, name) values ('20261207000300', 'onboarding_state') on conflict (version) do nothing;

commit;

-- Two-factor sign-in is enforced by the database, not only by the app.
--
-- Before this, a person with two-factor sign-in turned on still got a working token right
-- after the password step (Supabase calls it aal1). The app then asked for the
-- authenticator code, but anyone holding only the password could skip the app and read or
-- change that person's data straight through the Supabase API.
--
-- Now a token from a person who has a verified authenticator must also have passed the
-- authenticator step (aal2). People without two-factor sign-in, the service role (Edge
-- Functions, scheduled alerts), pg_cron and the SQL editor are not affected.
--
-- Three layers, all using public.qadr_mfa_ok():
--   1. A PostgREST pre-request check: every Data API call (tables, views, RPCs, GraphQL) is
--      refused with HTTP 401 and code "sifr_aal2_required". This is what covers the
--      security definer functions, which skip row level security.
--   2. A restrictive row level security policy on every public table, in case the
--      pre-request setting is ever lost and for Realtime.
--   3. The same restrictive policy on storage.objects (receipt pictures), since Storage
--      doesn't go through the Data API.
-- Apps already installed see the 401 as an expired sign-in and ask the person to sign in
-- again (password, then code).
--
-- Rollback:
--   alter role authenticator reset pgrst.db_pre_request; notify pgrst, 'reload config';
--   do $$ declare t record; begin for t in select schemaname, tablename from pg_policies
--     where policyname = 'qadr_require_mfa' loop
--     execute format('drop policy qadr_require_mfa on %I.%I', t.schemaname, t.tablename);
--   end loop; end $$;
--   drop function if exists public.qadr_check_request(), public.qadr_mfa_ok();

begin;

-- True unless the caller is a signed-in person with a verified authenticator whose token
-- hasn't passed the authenticator step.
create or replace function public.qadr_mfa_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is null
      or coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = (select auth.uid()) and f.status = 'verified'
      );
$$;

revoke all on function public.qadr_mfa_ok() from public;
grant execute on function public.qadr_mfa_ok() to anon, authenticated, service_role;

-- Runs before every Data API request (as the request's own role).
create or replace function public.qadr_check_request()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.qadr_mfa_ok() then
    raise sqlstate 'PGRST' using
      message = json_build_object(
        'code', 'sifr_aal2_required',
        'message', 'Enter the code from your authenticator app to continue.')::text,
      detail = json_build_object('status', 401, 'status_text', 'Unauthorized')::text;
  end if;
end;
$$;

revoke all on function public.qadr_check_request() from public;
grant execute on function public.qadr_check_request() to anon, authenticated, service_role;

alter role authenticator set pgrst.db_pre_request = 'public.qadr_check_request';

-- Every public table with row level security gets the restrictive policy. A new table
-- needs it too (supabase/tests/require_two_factor.test.sql checks this).
do $$
declare
  t record;
begin
  for t in
    select n.nspname, c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity
  loop
    execute format('drop policy if exists qadr_require_mfa on %I.%I', t.nspname, t.relname);
    execute format(
      'create policy qadr_require_mfa on %I.%I as restrictive for all to authenticated '
      'using ((select public.qadr_mfa_ok())) with check ((select public.qadr_mfa_ok()))',
      t.nspname, t.relname);
  end loop;
end $$;

drop policy if exists qadr_require_mfa on storage.objects;
create policy qadr_require_mfa on storage.objects as restrictive for all to authenticated
  using ((select public.qadr_mfa_ok())) with check ((select public.qadr_mfa_ok()));

-- Record this change in the database's migration list (docs/database-changes.md).
insert into supabase_migrations.schema_migrations (version, name) values ('20270101000600', 'require_two_factor') on conflict (version) do nothing;

commit;

-- PostgREST picks up the new pre-request setting.
notify pgrst, 'reload config';

-- Two-factor sign-in enforced by the database: a password-only token of a person with an
-- authenticator gets nothing, through tables, security definer functions or storage.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u text, aal text default 'aal2') returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false),
            set_config('request.jwt.claims', jsonb_build_object('sub', '00000000-0000-0000-0000-0000000000' || u, 'aal', aal, 'role', 'authenticated')::text, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(q text, what text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then raise notice 'ok: % (%)', what, sqlerrm; return; end;
     raise exception 'FAILED: % (no error)', what; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

-- a has two-factor on, b has none, c only started setting it up (unverified).
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test');
insert into auth.mfa_factors (user_id, status) values
  ('00000000-0000-0000-0000-00000000000a', 'verified'),
  ('00000000-0000-0000-0000-00000000000c', 'unverified');
insert into public.qadr_accounts (user_id, name) select u.id, 'Cash ' || u.email from auth.users u;

select pg_temp.expect(
  (select setconfig::text like '%pgrst.db_pre_request=public.qadr_check_request%'
     from pg_db_role_setting where setrole = 'authenticator'::regrole),
  'the Data API runs the check before every request');
select pg_temp.expect(not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity
      and not exists (select 1 from pg_policies p where p.schemaname = 'public'
        and p.tablename = c.relname and p.policyname = 'qadr_require_mfa' and p.permissive = 'RESTRICTIVE')),
  'every public table has the two-factor policy (add it to new tables)');
select pg_temp.expect(exists (select 1 from pg_policies where schemaname = 'storage'
    and tablename = 'objects' and policyname = 'qadr_require_mfa'), 'receipt pictures too');

set role authenticated;

select pg_temp.as_user('0a', 'aal1');
select pg_temp.expect(not public.qadr_mfa_ok(), 'password only, with an authenticator: not enough');
select pg_temp.fails('select public.qadr_check_request()', 'the Data API refuses the request');
select pg_temp.expect((select count(*) from public.qadr_accounts) = 0, 'tables show nothing');
select pg_temp.fails($$insert into public.qadr_accounts (name) values ('Sneaky')$$, 'and take no new rows');

select pg_temp.as_user('0a', 'aal2');
select pg_temp.expect(public.qadr_mfa_ok(), 'after the authenticator step: fine');
select public.qadr_check_request();
select pg_temp.expect((select count(*) from public.qadr_accounts) = 1, 'and the data is back');

select pg_temp.as_user('0b', 'aal1');
select pg_temp.expect(public.qadr_mfa_ok(), 'no two-factor sign-in: the password is enough');
select public.qadr_check_request();
select pg_temp.expect((select count(*) from public.qadr_accounts) = 1, 'and sees their own data');

select pg_temp.as_user('0c', 'aal1');
select pg_temp.expect(public.qadr_mfa_ok(), 'an unfinished authenticator setup doesn''t lock anyone out');

reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '{"role":"anon"}', false);
select public.qadr_check_request();
select pg_temp.expect(true, 'signed-out requests pass the check (row level security still applies)');

reset role;
set role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
select public.qadr_check_request();
select pg_temp.expect(true, 'the service role (Edge Functions, alerts) passes');

reset role;
select pg_temp.expect(true, 'PASSED');

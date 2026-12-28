-- The currency-default triggers still run once their EXECUTE grants are gone.
\set ON_ERROR_STOP 1
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
grant execute on all functions in schema pg_temp to authenticated;

select pg_temp.expect(not has_function_privilege('anon', 'public.qadr_default_account_currency()', 'execute'), 'anon can''t call the account currency trigger function');
select pg_temp.expect(not has_function_privilege('authenticated', 'public.qadr_default_household_currency()', 'execute'), 'signed-in users can''t call the household currency trigger function');

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'a@example.test');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a1', 'A card');
select pg_temp.expect((select currency from public.qadr_accounts where id = '20000000-0000-0000-0000-0000000000a1') = 'AED', 'a new account still gets a default currency');
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000001', 'Home');
select pg_temp.expect((select currency from public.qadr_households where id = '10000000-0000-0000-0000-000000000001') = 'AED', 'a new household still gets a default currency');
reset role;
select 'ALL TRIGGER FUNCTION GRANT CHECKS PASSED';

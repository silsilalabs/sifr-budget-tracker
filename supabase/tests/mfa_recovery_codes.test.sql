-- Two-factor recovery codes: who can make them, that only a hash is kept, and that a code
-- works once, for its own person, with a lockout after repeated wrong codes.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u text, aal text default 'aal2') returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false),
            set_config('request.jwt.claims', jsonb_build_object('aal', aal)::text, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(q text, what text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then raise notice 'ok: % (%)', what, sqlerrm; return; end;
     raise exception 'FAILED: % (no error)', what; end $$;
grant execute on all functions in schema pg_temp to authenticated, service_role;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');
create table made (who text, codes text[]);
grant all on made to authenticated, service_role;

set role authenticated;

select pg_temp.as_user('0a', 'aal1');
select pg_temp.fails('select public.qadr_mfa_recovery_create()', 'a password-only session can''t make codes');
select pg_temp.fails('select public.qadr_mfa_recovery_clear()', 'or clear them');

select pg_temp.as_user('0a');
insert into made select 'a', public.qadr_mfa_recovery_create();
select pg_temp.expect((select cardinality(codes) = 10 and
    (select bool_and(c ~ '^[2-9A-HJKMNP-Z]{5}-[2-9A-HJKMNP-Z]{5}$') from unnest(codes) c) and
    (select count(distinct c) = 10 from unnest(codes) c) from made where who = 'a'),
  'ten different codes in the easy-to-read form');
select pg_temp.expect((public.qadr_mfa_recovery_status() ->> 'remaining')::int = 10, 'status counts ten left');
select pg_temp.fails('select code_hash from public.qadr_mfa_recovery_codes', 'the hashes can''t be read');
select pg_temp.fails($$insert into public.qadr_mfa_recovery_codes (user_id, code_hash) values (auth.uid(), 'x')$$,
  'codes can''t be added directly');
select pg_temp.fails($$select public.qadr_mfa_recovery_redeem(auth.uid(), 'x')$$, 'people can''t redeem directly');
select pg_temp.fails($$select public.qadr_mfa_recovery_reset(auth.uid())$$, 'or reset directly');

select pg_temp.as_user('0b');
select pg_temp.expect((public.qadr_mfa_recovery_status() ->> 'total')::int = 0, 'nobody sees another person''s codes');

reset role;
set role service_role;
select pg_temp.expect(public.qadr_mfa_recovery_redeem('00000000-0000-0000-0000-00000000000b',
    (select codes[1] from made where who = 'a')) = 'none', 'a code doesn''t work for someone else');
select pg_temp.expect(public.qadr_mfa_recovery_redeem('00000000-0000-0000-0000-00000000000a',
    (select lower(replace(codes[1], '-', ' ')) from made where who = 'a')) = 'ok',
  'a code works, whatever its case or spacing');
select pg_temp.expect(public.qadr_mfa_recovery_redeem('00000000-0000-0000-0000-00000000000a',
    (select codes[1] from made where who = 'a')) = 'invalid', 'and only once');
select pg_temp.expect((select count(*) = 1 from public.qadr_mfa_recovery_codes where used_at is not null),
  'the used code is marked');
select pg_temp.expect((select bool_and(code_hash !~* replace(m.codes[2], '-', '')) from public.qadr_mfa_recovery_codes, made m where m.who = 'a'),
  'codes are not stored as written');
do $$ begin for i in 1..4 loop perform public.qadr_mfa_recovery_redeem('00000000-0000-0000-0000-00000000000a', 'WRONG-CODE' || i); end loop; end $$;
select pg_temp.expect(public.qadr_mfa_recovery_redeem('00000000-0000-0000-0000-00000000000a',
    (select codes[2] from made where who = 'a')) = 'locked', 'five wrong codes lock recovery, even for a good code');
update public.qadr_mfa_recovery_attempts set attempted_at = now() - interval '20 minutes';
select pg_temp.expect(public.qadr_mfa_recovery_redeem('00000000-0000-0000-0000-00000000000a',
    (select codes[2] from made where who = 'a')) = 'ok', 'the lock lifts after 15 minutes');
select public.qadr_mfa_recovery_reset('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect((select count(*) = 0 from public.qadr_mfa_recovery_codes)
    and (select count(*) = 0 from public.qadr_mfa_recovery_attempts), 'reset drops the old codes and attempts');

reset role;
set role authenticated;
select pg_temp.as_user('0a');
insert into made select 'a2', public.qadr_mfa_recovery_create();
insert into made select 'a3', public.qadr_mfa_recovery_create();
select pg_temp.expect((public.qadr_mfa_recovery_status() ->> 'total')::int = 10, 'new codes replace the old set');
select public.qadr_mfa_recovery_clear();
select pg_temp.expect((public.qadr_mfa_recovery_status() ->> 'total')::int = 0, 'clearing removes them');
reset role;
select 'PASSED';

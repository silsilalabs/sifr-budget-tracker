-- Two-factor recovery codes: a way back in after losing the phone with the authenticator app.
--
-- A person with two-factor sign-in turned on makes 10 one-time codes and keeps them somewhere
-- safe. Only a SHA-256 hash of each code (salted with the person's id) is kept. On the sign-in
-- screen, after the password, a code can stand in for the authenticator: the `mfa-recovery`
-- Edge Function asks qadr_mfa_recovery_redeem() whether the code is good, removes the
-- person's authenticators with the admin API, and then calls qadr_mfa_recovery_reset(). The
-- person is signed in with two-factor sign-in off and is asked to set it up again.
--
-- Making codes needs a session that passed the authenticator check (aal2), so a stolen
-- password alone can't make or see codes. Five wrong codes in 15 minutes lock recovery for
-- that person until the window passes.
--
-- Additive only: two new tables and new functions. Works on the Free plan.
--
-- Rollback (after rolling back the UI and the mfa-recovery function):
--   drop function if exists public.qadr_mfa_recovery_reset(uuid),
--     public.qadr_mfa_recovery_redeem(uuid, text), public.qadr_mfa_recovery_clear(),
--     public.qadr_mfa_recovery_status(), public.qadr_mfa_recovery_create(),
--     public.qadr_mfa_recovery_hash(uuid, text);
--   drop table if exists public.qadr_mfa_recovery_attempts, public.qadr_mfa_recovery_codes;

begin;

create extension if not exists pgcrypto with schema extensions;

create table public.qadr_mfa_recovery_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  code_hash text not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, code_hash)
);

-- Wrong codes only, for the lockout.
create table public.qadr_mfa_recovery_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index qadr_mfa_recovery_attempts_user_idx
  on public.qadr_mfa_recovery_attempts (user_id, attempted_at);

-- Nobody reads these tables directly: only the functions below.
alter table public.qadr_mfa_recovery_codes enable row level security;
alter table public.qadr_mfa_recovery_attempts enable row level security;
revoke all on public.qadr_mfa_recovery_codes, public.qadr_mfa_recovery_attempts
  from public, anon, authenticated;
grant select, insert, update, delete on public.qadr_mfa_recovery_codes,
  public.qadr_mfa_recovery_attempts to service_role;

-- The stored form of a code: case, spaces and dashes don't matter.
create function public.qadr_mfa_recovery_hash(p_user uuid, p_code text)
 returns text language sql immutable set search_path to ''
as $function$
  select encode(extensions.digest(
    p_user::text || ':' || regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g'),
    'sha256'), 'hex');
$function$;
revoke execute on function public.qadr_mfa_recovery_hash(uuid, text) from public, anon, authenticated;

-- New codes for the signed-in person, replacing any old ones. Shown this once.
create function public.qadr_mfa_recovery_create()
 returns text[] language plpgsql volatile security definer set search_path to ''
as $function$
declare
  uid uuid := (select auth.uid());
  -- No 0/O, 1/I/L, so a code copied by hand reads back the same.
  alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  codes text[] := '{}';
  code text;
  b int;
begin
  if uid is null then raise exception 'Please sign in.'; end if;
  if coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    raise exception 'Confirm with your authenticator app first.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('qadr_mfa_recovery:' || uid::text, 0));
  delete from public.qadr_mfa_recovery_codes where user_id = uid;
  while cardinality(codes) < 10 loop
    code := '';
    while char_length(code) < 10 loop
      b := get_byte(extensions.gen_random_bytes(1), 0);
      -- 248 = 31 * 8: drop the top bytes so every letter is equally likely.
      if b < 248 then code := code || substr(alphabet, b % 31 + 1, 1); end if;
    end loop;
    code := left(code, 5) || '-' || right(code, 5);
    if not code = any(codes) then
      codes := codes || code;
      insert into public.qadr_mfa_recovery_codes (user_id, code_hash)
      values (uid, public.qadr_mfa_recovery_hash(uid, code));
    end if;
  end loop;
  delete from public.qadr_mfa_recovery_attempts where user_id = uid;
  return codes;
end $function$;

-- How many codes the signed-in person has left, without the codes.
create function public.qadr_mfa_recovery_status()
 returns jsonb language sql stable security definer set search_path to ''
as $function$
  select jsonb_build_object(
    'total', count(*),
    'remaining', count(*) filter (where c.used_at is null),
    'created_at', min(c.created_at))
  from public.qadr_mfa_recovery_codes c
  where c.user_id = (select auth.uid());
$function$;

-- Drops the signed-in person's codes, when they turn two-factor sign-in off.
create function public.qadr_mfa_recovery_clear()
 returns void language plpgsql volatile security definer set search_path to ''
as $function$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'Please sign in.'; end if;
  if coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    raise exception 'Confirm with your authenticator app first.';
  end if;
  delete from public.qadr_mfa_recovery_codes where user_id = uid;
end $function$;

-- For the mfa-recovery function only (service role): uses up one code.
-- Answers 'ok', 'invalid', 'none' (no codes left) or 'locked' (too many wrong codes).
create function public.qadr_mfa_recovery_redeem(p_user uuid, p_code text)
 returns text language plpgsql volatile security definer set search_path to ''
as $function$
declare used uuid;
begin
  if p_user is null then return 'invalid'; end if;
  perform pg_advisory_xact_lock(hashtextextended('qadr_mfa_recovery:' || p_user::text, 0));
  if (select count(*) from public.qadr_mfa_recovery_attempts a
       where a.user_id = p_user and a.attempted_at > now() - interval '15 minutes') >= 5 then
    return 'locked';
  end if;
  if not exists (select 1 from public.qadr_mfa_recovery_codes c
                  where c.user_id = p_user and c.used_at is null) then
    return 'none';
  end if;
  update public.qadr_mfa_recovery_codes c set used_at = now()
   where c.user_id = p_user and c.used_at is null
     and c.code_hash = public.qadr_mfa_recovery_hash(p_user, left(coalesce(p_code, ''), 64))
  returning c.id into used;
  if used is null then
    insert into public.qadr_mfa_recovery_attempts (user_id) values (p_user);
    delete from public.qadr_mfa_recovery_attempts a
     where a.user_id = p_user and a.attempted_at < now() - interval '1 day';
    return 'invalid';
  end if;
  return 'ok';
end $function$;

-- For the mfa-recovery function only: once the authenticators are gone, the old codes go too.
create function public.qadr_mfa_recovery_reset(p_user uuid)
 returns void language sql volatile security definer set search_path to ''
as $function$
  delete from public.qadr_mfa_recovery_codes where user_id = p_user;
  delete from public.qadr_mfa_recovery_attempts where user_id = p_user;
$function$;

revoke execute on function public.qadr_mfa_recovery_create(), public.qadr_mfa_recovery_status(),
  public.qadr_mfa_recovery_clear(), public.qadr_mfa_recovery_redeem(uuid, text),
  public.qadr_mfa_recovery_reset(uuid) from public, anon;
revoke execute on function public.qadr_mfa_recovery_redeem(uuid, text),
  public.qadr_mfa_recovery_reset(uuid) from authenticated;
grant execute on function public.qadr_mfa_recovery_create(), public.qadr_mfa_recovery_status(),
  public.qadr_mfa_recovery_clear() to authenticated;
grant execute on function public.qadr_mfa_recovery_redeem(uuid, text),
  public.qadr_mfa_recovery_reset(uuid), public.qadr_mfa_recovery_hash(uuid, text) to service_role;

-- Record this change in the database's migration list (docs/database-changes.md).
insert into supabase_migrations.schema_migrations (version, name) values ('20270101000400', 'mfa_recovery_codes') on conflict (version) do nothing;

commit;

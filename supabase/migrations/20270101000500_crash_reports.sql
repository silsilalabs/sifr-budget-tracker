-- Crash reports: a small error log the app owner can read in Settings.
-- See docs/crash-reports.md.
--
-- Reports reach the database only through the crash-report Edge Function,
-- which cleans them (src/crashReport.ts) and calls qadr_record_crash with the
-- service role. A report holds no user id, email, IP address, amount, payee or
-- message text. Repeats of the same crash add to one row's count.
--
-- qadr_app_admins lists who may read them. Add yourself once:
--   insert into public.qadr_app_admins (user_id)
--   select id from auth.users where email = '<your sign-in email>';

create table if not exists public.qadr_app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.qadr_app_admins enable row level security;
revoke all on public.qadr_app_admins from anon, authenticated;

create table if not exists public.qadr_crash_reports (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique,
  platform text not null check (platform in ('web', 'android')),
  kind text not null check (kind in ('render', 'error', 'promise', 'native')),
  error_name text not null check (char_length(error_name) <= 80),
  message text not null check (char_length(message) <= 300),
  stack text not null default '' check (char_length(stack) <= 2000),
  where_in_app text not null default '' check (char_length(where_in_app) <= 40),
  versions text[] not null default '{}',
  occurrences integer not null default 1,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  status text not null default 'new' check (status in ('new', 'seen', 'fixed')),
  alerted_at timestamptz
);
create index if not exists qadr_crash_reports_last_seen_idx on public.qadr_crash_reports (last_seen desc);
create index if not exists qadr_crash_reports_alerted_idx on public.qadr_crash_reports (alerted_at)
  where alerted_at is not null;
alter table public.qadr_crash_reports enable row level security;
revoke all on public.qadr_crash_reports from anon, authenticated;

create or replace function public.qadr_is_app_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.qadr_app_admins a where a.user_id = (select auth.uid()));
$$;
revoke all on function public.qadr_is_app_admin() from public, anon;
grant execute on function public.qadr_is_app_admin() to authenticated;

-- Called by the crash-report Edge Function only. Returns the row and whether
-- the owner should get an alert: a crash never seen before, or one marked
-- fixed that came back. At most 10 alerts an hour.
create or replace function public.qadr_record_crash(
  p_platform text,
  p_kind text,
  p_name text,
  p_message text,
  p_stack text,
  p_where text,
  p_version text,
  p_group_key text
)
returns table (id uuid, alert boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fingerprint text := md5(coalesce(p_group_key, ''));
  v_version text := left(coalesce(nullif(p_version, ''), 'unknown'), 40);
  v_row public.qadr_crash_reports%rowtype;
  v_was_fixed boolean := false;
  v_alert boolean := false;
begin
  -- Old crashes nobody has seen in 180 days go.
  delete from public.qadr_crash_reports r where r.last_seen < now() - interval '180 days';

  select * into v_row from public.qadr_crash_reports r where r.fingerprint = v_fingerprint for update;
  if found then
    v_was_fixed := v_row.status = 'fixed';
    update public.qadr_crash_reports r set
      occurrences = least(r.occurrences, 2000000000) + 1,
      last_seen = now(),
      versions = case
        when v_version = any (r.versions) then r.versions
        else (array_append(r.versions, v_version))[greatest(1, cardinality(r.versions) - 8):]
      end,
      status = case when r.status = 'fixed' then 'new' else r.status end,
      alerted_at = case when r.status = 'fixed' then null else r.alerted_at end
    where r.id = v_row.id
    returning * into v_row;
  else
    -- A cap on distinct crashes, so junk sent to the function can't fill the database.
    if (select count(*) from public.qadr_crash_reports) >= 2000 then
      return;
    end if;
    insert into public.qadr_crash_reports as r
      (fingerprint, platform, kind, error_name, message, stack, where_in_app, versions)
    values (
      v_fingerprint, p_platform, p_kind,
      left(coalesce(nullif(p_name, ''), 'Error'), 80),
      left(coalesce(p_message, ''), 300),
      left(coalesce(p_stack, ''), 2000),
      left(coalesce(p_where, ''), 40),
      array[v_version]
    )
    returning * into v_row;
  end if;

  if v_row.alerted_at is null
     and (select count(*) from public.qadr_crash_reports r where r.alerted_at > now() - interval '1 hour') < 10 then
    update public.qadr_crash_reports r set alerted_at = now() where r.id = v_row.id;
    v_alert := true;
  end if;

  id := v_row.id;
  alert := v_alert;
  return next;
end;
$$;
revoke all on function public.qadr_record_crash(text, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.qadr_record_crash(text, text, text, text, text, text, text, text) to service_role;

create or replace function public.qadr_list_crash_reports()
returns setof public.qadr_crash_reports
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.qadr_is_app_admin() then
    raise exception 'Only the app owner can see crash reports.' using errcode = '42501';
  end if;
  return query
    select * from public.qadr_crash_reports r
    order by (r.status = 'fixed'), r.last_seen desc
    limit 300;
end;
$$;
revoke all on function public.qadr_list_crash_reports() from public, anon;
grant execute on function public.qadr_list_crash_reports() to authenticated;

-- p_status 'deleted' removes the row.
create or replace function public.qadr_set_crash_status(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.qadr_is_app_admin() then
    raise exception 'Only the app owner can change crash reports.' using errcode = '42501';
  end if;
  if p_status = 'deleted' then
    delete from public.qadr_crash_reports r where r.id = p_id;
  elsif p_status in ('new', 'seen', 'fixed') then
    update public.qadr_crash_reports r set status = p_status where r.id = p_id;
  else
    raise exception 'Unknown status.' using errcode = '22023';
  end if;
end;
$$;
revoke all on function public.qadr_set_crash_status(uuid, text) from public, anon;
grant execute on function public.qadr_set_crash_status(uuid, text) to authenticated;

-- Record this change in the database's migration list (docs/database-changes.md).
insert into supabase_migrations.schema_migrations (version, name) values ('20270101000500', 'crash_reports') on conflict (version) do nothing;

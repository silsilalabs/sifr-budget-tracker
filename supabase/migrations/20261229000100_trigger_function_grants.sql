-- The currency-default trigger functions from 20261226000100 kept Supabase's
-- default EXECUTE grants for anon and authenticated, so both were reachable as
-- /rest/v1/rpc endpoints (Supabase advisor 0028 and 0029). Triggers don't need
-- EXECUTE on their function, so inserts keep working without the grants.
revoke execute on function public.qadr_default_account_currency() from anon, authenticated;
revoke execute on function public.qadr_default_household_currency() from anon, authenticated;

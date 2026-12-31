# Two-factor recovery

Two ways back in for someone who loses the phone with their authenticator app. Both work on Supabase's Free plan.

## Second phone

Settings > Security lists the phones (Supabase TOTP factors) on the account and offers **Add another phone**, up to five. Each one gets its own QR code. At sign-in the app challenges the first phone, and if the code doesn't match it tries the others, so a code from any phone works.

## Recovery codes

- Turning on two-factor sign-in makes 10 one-time codes (`XXXXX-XXXXX`) and shows them once, with Copy and Download. **Make new codes** replaces them later; the row shows how many are left.
- Only a SHA-256 hash of each code, salted with the person's id, is stored (`qadr_mfa_recovery_codes`). Nobody can read that table from the app.
- Making or clearing codes needs a session that passed the authenticator step (`aal2`), so a password alone can't.
- On the sign-in screen, **Lost your phone? Use a recovery code** takes a code after the password. The `mfa-recovery` Edge Function checks it with `qadr_mfa_recovery_redeem()`, which uses it up. Five wrong codes in 15 minutes lock recovery for that account until the window passes.
- A good code removes the account's authenticators with the admin API and drops the remaining codes. The person lands in Settings with two-factor sign-in off and a note asking them to set it up on the new phone.

## Setup

1. Run `supabase/migrations/20270101000400_mfa_recovery_codes.sql` in the SQL editor.
2. Deploy the function from the repository's root: `supabase functions deploy mfa-recovery`. It needs no extra secrets.

Until both are done, the Security page says recovery codes aren't set up on the server yet, and everything else works as before.

## Rollback

The SQL file's header has the rollback statements. Undeploy with `supabase functions delete mfa-recovery`.

## The database enforces two-factor sign-in

`supabase/migrations/20270101000600_require_two_factor.sql` makes the database itself refuse a token that skipped the authenticator step, for anyone with a verified authenticator. Without it, a password alone was enough to read data straight from the Supabase API, even though the app asked for the code.

- `public.qadr_mfa_ok()` is the rule: true for people without two-factor sign-in, for tokens that passed the code (`aal2`), and for the service role, pg_cron and the SQL editor.
- A PostgREST pre-request check (`public.qadr_check_request`, set on the `authenticator` role) answers every Data API call that breaks the rule with HTTP 401 and code `sifr_aal2_required`. This covers the security definer functions too, which skip row level security.
- A restrictive policy `qadr_require_mfa` on every public table and on `storage.objects` covers Realtime and Storage, and still holds if the pre-request setting is ever lost. **A new table needs the same policy**; `supabase/tests/require_two_factor.test.sql` fails until it has one.
- `zewar-link`, `notify-test` and `push-test` check the same rule (`supabase/functions/_shared/twoFactor.ts`). `mfa-recovery` takes a password-only token on purpose. `fx-rate` returns public exchange rates and isn't checked.
- The app treats the 401 as "enter your code": it signs out of the open workspace and shows the authenticator prompt. Older installed Android apps see it as an expired sign-in and ask for the password, then the code.

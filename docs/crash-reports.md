# Crash reports

The app's own small error log. When the website or the Android app crashes, it sends a
cleaned report to the `crash-report` Edge Function, which stores it in
`public.qadr_crash_reports` and tells the app owner about crashes that are new, or that came
back after being marked fixed. It runs on Supabase's Free plan and uses no outside service.

## What is sent

- **Website and Android screens:** a page that fails to draw (`render`), an uncaught error
  (`error`) and an unhandled promise rejection (`promise`). Sent by `src/crashReporter.ts`,
  started first thing in `src/crashSetup.ts`.
- **Android app itself** (`native`): `CrashRecorder.kt` saves the crash on the phone, from
  `QadrApplication`, so SMS receivers and background jobs are covered too. The app sends it the
  next time it opens.

Each report has the error type, a cleaned message, code locations (file names and line
numbers), the page name and the app version. `src/crashReport.ts` cleans it on the device and
the function cleans it again: quoted text, emails, links, ids, numbers and long tokens are taken
out of the message. A thrown value that isn't an Error is reported by its type only.

A report holds no user id, email, IP address, amounts, payees or message text. It goes without a
sign-in token, so it can't be tied to an account. Failed downloads, extension errors and
`Script error.` are skipped. Each page load sends at most 10, once per kind of crash.

People can turn it off in **Settings > Crash reports**, saved on that device. The privacy policy
("Crash reports") and the Play data-safety answers (`store/play-console-answers.md`, crash
logs) describe this. Change them if what is sent changes.

## Grouping and limits

Reports of the same crash (same platform, kind, error type, message and first code location,
ignoring line numbers and build hashes) add to one row: `occurrences`, `last_seen` and the
last 10 `versions`. There are at most 2,000 rows. Rows not seen for 180 days are deleted. Alerts
are capped at 10 an hour.

## Setup

1. Run `supabase/migrations/20270101000500_crash_reports.sql` in the SQL editor.
2. Make yourself the owner:
   ```sql
   insert into public.qadr_app_admins (user_id)
   select id from auth.users where email = '<your sign-in email>';
   ```
3. Deploy the function: `supabase functions deploy crash-report --no-verify-jwt`.
4. Alerts use secrets that are already there for other features: `SMTP_*` for email and
   `VAPID_*` for push to the devices where you turned on push notifications. With neither, the
   crashes are still listed in Settings.

Until step 3, the app's reports get no answer and are dropped quietly. The website keeps at most
5 to retry later.

## Reading them

Signed in as the owner, **Settings > Crash reports** lists every crash, newest first, with its
count, versions and code locations. Mark it **fixed** once a fix is live: if it happens again,
it comes back as new and you get another alert.

Line numbers point into the minified build. To find the source line, build the same commit with
`npx vite build --sourcemap` and look the position up in the `.map` file.

# Nightly backups to the mini PC

Supabase's Free plan has no automatic backups. `scripts/backup/` gives Sifr its own:
every night the mini PC copies the live database and receipt files, checks that the copy
restores, encrypts it and keeps a rolling history.

```
Supabase (live)  ──pg_dump over TLS──▶  mini PC: backup container
                                         1. dump roles, schema, data, migration history,
                                            auth/storage schemas, receipt files
                                         2. restore into a throwaway database on verify-db
                                            and compare every table's row count
                                         3. encrypt with the age PUBLIC key
                                         4. keep 14 daily, 8 weekly, 12 monthly copies
```

- **Nothing leaves your network.** The mini PC pulls from Supabase. No GitHub Actions,
  artifacts or other cloud storage is involved, and the repo never holds a dump.
- **Only you can open a backup.** Backups are encrypted with [age](https://age-encryption.org)
  to a public key. The private key is not on the mini PC. Unencrypted files only exist in
  a temp folder during the run and are deleted after it.
- **Every backup is test-restored before it is kept.** If the restore fails or any table's
  row count differs, the run fails and the copy is not kept.
- **Everything runs in Docker**, including the 3 AM schedule, so the host OS doesn't
  matter. The commands below are for a Linux shell. On Windows, use the same commands in
  PowerShell with Docker Desktop.

## What a backup contains

| File | What |
|---|---|
| `roles.sql`, `schema.sql`, `data.sql` | The Supabase CLI's own `db dump` output (roles, our schemas, all data incl. `auth.users`) |
| `history_*.sql` | `supabase_migrations` history, so you can tell which SQL is applied |
| `managed_schema.dump` | The `auth` and `storage` schemas, used by the test restore |
| `customizations.sql` | Our triggers and policies on `auth`/`storage` tables (e.g. household hand-over on `auth.users`, receipt policies) |
| `storage/` | Receipt files |
| `row_counts.tsv`, `manifest.txt`, `SHA256SUMS` | What's inside, used to check restores |

Not in a backup (set these up again by hand after a full rebuild): Edge Function secrets,
Auth settings (site URL, redirect URLs, SMTP, providers), API keys, and the Vercel and
Android app settings that point at the project. Edge Function code is in this repo.

## Setup on the mini PC (once, about 15 minutes)

1. **Get the files.** Only `scripts/backup/` is needed:
   ```sh
   git clone --depth 1 --filter=blob:none --sparse https://github.com/silsilalabs/sifr-budget-tracker.git sifr
   cd sifr && git sparse-checkout set scripts/backup && cd scripts/backup
   ```
2. **Make the settings file:** `cp .env.example .env && chmod 600 .env`, then fill in:
   - `SUPABASE_DB_URL`: Supabase dashboard → **Connect** → **Session pooler** URI, with the
     database password in it. Use the session pooler (port 5432 on `*.pooler.supabase.com`):
     the direct `db.<ref>.supabase.co` host is IPv6-only on the Free plan.
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (Settings → API Keys) for receipt files.
   - `TZ` if you're not in UAE time.
3. **Make the encryption key:** `docker compose run --rm backup keygen`
   - Save the `AGE-SECRET-KEY-…` line in your password manager **and** on paper or a USB
     stick. Without it no backup can be opened.
   - Put the `AGE_RECIPIENT=age1…` line in `.env`.
   - Don't save the private key on the mini PC.
4. **Start it:** `docker compose up -d --build`. The first backup runs right away, because
   none exists yet. Watch it with `docker compose logs -f backup`. It should end with
   `every row count matches` and `done`.
5. **Optional, recommended: get an alert when a night is missed.** Make a free check on an
   uptime monitor such as healthchecks.io (period 1 day, grace 2 hours), put its ping URL
   in `HEALTHCHECK_URL`, then run `docker compose up -d`. It only receives "started / ok /
   failed" pings, never data.

The schedule catches up on its own: if the mini PC was off and the last good backup is over
26 hours old, it runs as soon as the container starts again. A failed run retries twice, an
hour apart.

## Everyday commands

Run these in `scripts/backup/`:

```sh
docker compose run --rm backup status       # last good backup and the copies kept
docker compose run --rm backup backup       # take one now (e.g. before running risky SQL)
docker compose logs --tail 50 backup         # what happened last night
```

**Before running a big SQL change by hand, take a backup first.**

## Monthly restore drill (5 minutes)

This proves your saved private key opens the latest backup:

```sh
docker compose run --rm -it backup test-restore latest
```

Paste the private key when asked. It isn't shown and stays in memory only. The command
should end with `Test restore OK`. It restores into a throwaway database and deletes it.

## Restoring

Every restore asks for the private key. Commands that write to a real database also ask you
to type its host name first.

### Look at an old copy (safe, changes nothing live)

```sh
docker compose run --rm -it backup restore sifr-2026-12-30_030000.tar.age --scratch
docker compose exec verify-db psql -U supabase_admin -d restore_sifr_2026_12_30_030000
```

### Undo a bad SQL script: put chosen tables back

This puts the listed tables back exactly as they were in the backup. Rows added or changed
in **those tables** since the backup are replaced. Other tables are not touched.
Take a fresh backup first, so you can go back if you pick the wrong tables.

```sh
docker compose run --rm -it \
  -e TARGET_DB_URL='<session pooler URL of the live project>' \
  backup restore latest --tables public.qadr_transactions,public.qadr_accounts
```

Before committing, it checks every link into and out of those tables. If, say, a transaction added since the backup points at an account the backup doesn't have, nothing is changed and it names the tables to add to the list. Afterwards it checks that each table's row count matches the backup.

### Rebuild everything in a new Supabase project

Use this if the project itself is lost. Create a new, empty project on
[database.new](https://database.new) (the Free plan allows two active projects). Don't run
any migrations in it. Then:

```sh
docker compose run --rm -it \
  -e TARGET_DB_URL='<session pooler URL of the NEW project>' \
  -e TARGET_SUPABASE_URL='https://<new-ref>.supabase.co' \
  -e TARGET_SERVICE_ROLE_KEY='<new service_role / secret key>' \
  backup restore latest --new-project
```

It refuses to run if the target already has Sifr tables. It loads roles, schema, data,
our auth/storage triggers and policies, migration history and receipt files, then checks
every row count. People keep their passwords, but everyone has to sign in again. After that:

1. Deploy the Edge Functions: `supabase functions deploy --project-ref <new-ref>`.
2. Set their secrets again (`supabase secrets set …`): `APP_URL`, `HOUSEHOLD_PUSH_SECRET`,
   `SMTP_*`, `VAPID_*`, `ZEWAR_FUNCTION_URL`.
3. Auth settings: site URL, redirect URLs (web and Android), SMTP, MFA.
4. Database webhook for `household-activity-push`, if it is used.
5. Vercel: `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` / `VITE_SUPABASE_ANON_KEY`,
   then redeploy. Rebuild the Android app if it has the URL built in.
6. Point the backup `.env` at the new project.

If 2FA codes stop working for someone after a rebuild, turn 2FA off for that person in the
dashboard and let them set it up again.

## How it was tested

Tested on a local Supabase stack built from `supabase/migrations`, with made-up users,
transactions and receipts (no real data):
- the nightly run, and that the run fails when a row count differs
- the test restore, the scratch restore, and putting back tables after a simulated bad
  `DELETE`/`UPDATE`
- a full rebuild into a second, empty stack. Restored users could sign in with their old
  passwords, row-level security still applied, receipt files matched byte for byte, and
  the `auth.users` trigger, storage policies and migration history all came across.

## Good to know

- `.env` holds the database password and service key: keep it `chmod 600`, never commit it.
- The `backups/` folder only holds encrypted files plus a small `*.manifest.txt` per copy
  with row counts, no personal data. You can copy `backups/` to a USB drive now and then
  for a second copy in another place.
- About 1–2 MB per night today, so a year of kept copies is well under 100 MB.
- `verify-db` is a scratch Postgres with no published ports. It only holds the test
  restore while a backup is running, plus any `--scratch` restores you keep.

# Database changes (SQL)

Every change to the Supabase database lives in `supabase/migrations/` as one
file named `YYYYMMDDHHMMSS_short_name.sql`. The number is the change's version
and must be unique.

## Each file records itself

The last statement of every file (inside its `begin; ... commit;`, if it has
one) adds the file's version to Supabase's migration list:

```sql
insert into supabase_migrations.schema_migrations (version, name) values ('20261216000100', 'audit_security_hardening') on conflict (version) do nothing;
```

So pasting a file into the Supabase SQL editor applies the change and records
it in one go. If the change fails, the transaction rolls back and nothing is
recorded. Running a file twice records it once.

## Which changes does the live database have?

Paste `supabase/migration-status.sql` into the SQL editor and run it. It only
reads. It lists each file the database hasn't recorded, or says
`All N changes are applied.` Anything listed should be pasted in order, oldest
first.

## Adding a change

1. Create `supabase/migrations/<next free number>_<name>.sql`. Use a number
   after the newest file, and check no open PR already uses it.
2. Run `npm run db:migrations -- --fix`. It adds the record line and updates
   `supabase/migration-status.sql`.
3. `npm test` (`tests/supabaseMigrations.test.ts`) fails if two files share a
   version, a file doesn't record itself, or the status file is out of date.

Don't use `supabase db push` against this project: the CLI writes its own
record for each file and would clash with the one the file already writes.

## History

On 2026-12-30 the live database was compared object by object with the repo
(tables, columns, indexes, triggers, policies, constraints, function bodies and
function grants). 52 of 55 files were live. Three had never been applied:
`20261216000100_audit_security_hardening`,
`20261227000100_household_currency_change` and
`20261229000200_trigger_function_grants` (renamed from `20261229000100`, which
`budget_rollover` also used). Before then, Supabase's list held only 6 entries
from the first setup, with versions that don't match any file; they can stay.

So on that database, run `supabase/one-off/2026-12-30-live-catch-up.sql` once
before relying on `migration-status.sql`. It records the 52 live changes and
applies the 3 missing ones. A fresh database doesn't need it: pasting every
migration in order records each one.

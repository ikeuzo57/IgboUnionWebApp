# Runbook: Supabase UAT project

For FND-004 (`.agents/tasks/FND-004-supabase-uat.md`). The owner does the dashboard steps; nothing here touches production. **Never paste a password, key or connection string into chat, Git, logs or the frontend.** Keep them in a password manager, then in GitHub environment secrets and the Droplet's env file. For UAT only, an untracked env file on your own computer (see section 4) is an acceptable minimum; production needs a password manager owned by the Union (see "Where credentials live" at the end).

Steps marked "decision" depend on the open decisions in the task file; the defaults shown are the proposals.

## 1. Create the project (owner)

1. Sign in to Supabase with a **Union-owned** email and create an organization for the Union. Add the Principal Engineer as a member.
2. Create a project named `igbo-union-uat`. Decisions: plan (proposal: free for UAT; production later on a paid plan with backups) and region (a US region near the Droplet).
3. When Supabase asks for a database password, generate a long random one and save it in your password manager (or, for UAT only, write it on paper and keep it somewhere safe). This is the `postgres` password, the administrator's. **Section 3 below** uses it once, to set the other two passwords from your own computer. It never goes in an env file, because neither the API nor Alembic uses it. If you lose it, reset it in the Supabase dashboard (Settings, Database, reset database password) and set the two role passwords again from `psql`.
4. Database settings: click the **Database** icon (a cylinder) in the narrow bar at the far left of the dashboard, then **Settings** under **Configuration** (the project Settings menu no longer lists Database). The page address ends in `/database/settings`:
   - Under **SSL Configuration**, turn on **Enforce SSL on incoming connections**, so the server refuses unencrypted connections whatever a client asks for. Do this now.
   - Under **Network Restrictions**, allow only the Droplet's IP address and the owner's own address. Do this once the Droplet exists, because restricting earlier would lock the deployed API out. This feature may need a paid plan: if the dashboard offers it only on a paid plan, skip it for UAT (the strong role passwords and Enforce SSL remain) and revisit it for production. Check the current plan limits in the dashboard; they change.

## 2. Close sign-up and the web API (owner)

1. Authentication, Sign In / Providers (the exact menu names change; look for the sign-up switch): turn **off** "Allow new users to sign up". Membership is invite-only. Keep "Confirm email" on.
2. Leave the Site URL and redirect URLs alone until the UAT domain exists (decision).
3. Settings, Data API: remove `app` from the exposed schemas. Preferably turn the Data API off entirely: every business request goes through FastAPI.
4. Do not create or copy the secret (service-role) key. It is first needed by MEM-006.

## 3. Create the two database roles (owner)

Run the SQL in the Supabase SQL editor. It sets **no passwords**: the editor keeps what you type as saved snippets and history, so a password typed there would be stored. The passwords are set afterwards from `psql`, which sends them already hashed. The **migration role** owns the `app` schema and is used only by Alembic. The **API role** reads and writes data but cannot change tables.

```sql
create role igbo_migrator login;
create role igbo_api      login;

-- Newer PostgreSQL versions need this before one role can create a schema owned by another.
grant igbo_migrator to postgres;

-- Supabase's own roles must be able to reach neither.
create schema app authorization igbo_migrator;
revoke all on schema app from public;
grant usage on schema app to igbo_api;

-- Tables and sequences the migration role creates are usable by the API role. Functions it
-- creates are not callable by everyone, so a future SECURITY DEFINER function cannot be
-- used by the API role to act with the migration role's rights.
alter default privileges for role igbo_migrator in schema app
    grant select, insert, update, delete on tables to igbo_api;
alter default privileges for role igbo_migrator in schema app
    grant usage, select on sequences to igbo_api;
alter default privileges for role igbo_migrator in schema app
    revoke execute on functions from public;

-- One slow query must not hold a connection, or a lock, for long.
alter role igbo_api set statement_timeout = '15s';
alter role igbo_api set lock_timeout = '5s';
alter role igbo_api set idle_in_transaction_session_timeout = '30s';
```

Then set the two passwords from your computer. `psql` asks for the `postgres` password, then `\password` asks for the new one twice and does not echo it. Use the session-pooler details from step 4 (user `postgres.<project-ref>`):

```
psql "host=<pooler-host> port=5432 dbname=postgres user=postgres.<project-ref> sslmode=require"
\password igbo_migrator
\password igbo_api
```

Delete the SQL snippet from the editor afterwards. The migration role can create tables in `app` (it owns the schema) but cannot create schemas, which is why Alembic only creates `app` when it is missing.

## 4. Connection details (owner)

Decision (proposal): the **session pooler**, because the Droplet has IPv4 and Supabase's direct connection is IPv6 only without a paid add-on. In the project's Connect dialog copy the session-pooler host and port. For a pooler, the user name is the role plus the project reference, for example `igbo_api.<project-ref>`; the dialog shows the exact form.

Two URLs, both with `?sslmode=require` (the API and Alembic refuse a remote URL without it):

```
DATABASE_URL=postgresql+psycopg://igbo_api.<project-ref>:<API PASSWORD>@<pooler-host>:5432/postgres?sslmode=require
MIGRATION_DATABASE_URL=postgresql+psycopg://igbo_migrator.<project-ref>:<MIGRATOR PASSWORD>@<pooler-host>:5432/postgres?sslmode=require
```

Generate each password from letters and digits only, 32 characters or more: no `\`, `@`, `:`, `/`, `#`, spaces or quotes. Those characters break the env-file format or the URL, and `uv` prints the whole offending line (password included) when it cannot parse an env file, so a bad character can leak a password into your terminal and logs. If a password must contain a special character, percent-encode it (for example `@` becomes `%40`) and check the file before use. Store both in the password manager. For UAT only, keeping the two URLs in the untracked file `backend/.env.uat` is an acceptable minimum, because every password can be reset from the dashboard. If you run commands against UAT from your machine, load that file with `uv run --env-file <file> ...`, so the passwords never land in your shell history. **The API container gets `DATABASE_URL` only.** If `MIGRATION_DATABASE_URL` is set for the API outside local development, the API refuses to start.

## 5. Run the migrations (needs the owner's go-ahead each time)

Run migrations as a one-off job that is separate from the running API, with the two URLs in the environment (not on the command line):

```
uv run --env-file <untracked env file> alembic upgrade head
```

Alembic uses `MIGRATION_DATABASE_URL`. On the Droplet the same applies: run `alembic upgrade head` as a one-off container started with the migration URL, never by adding the migration URL to the API container.

After the **first** migration only, take the right to edit migration history away from the API role:

```sql
revoke insert, update, delete on app.alembic_version from igbo_api;
``` Never run `downgrade` against UAT or production without explicit approval: it drops tables and their data (migrations 0005 and 0006 delete stored messages and membership requests).

## 6. Check the setup (owner or Claude)

```
sh infrastructure/supabase/check-uat.sh
```

It reads `DATABASE_URL` (the API role), `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from the environment and confirms: the API role can read and write `app` tables, it cannot create tables, and the project's web API does not serve `app` to an anonymous caller. It writes nothing that stays: the write check is rolled back.

## 7. Secrets

- GitHub: two environments. `uat` holds `DATABASE_URL` and is used by the deploy workflow. `uat-migrations` holds `MIGRATION_DATABASE_URL`, with required reviewers, and is used only by the migration job. (Secrets cannot be limited to one workflow, so a separate environment is what keeps the migration URL away from other jobs.)
- Droplet: an env file readable only by the deploying user, never in the repository.
- Rotate both database passwords after anyone who saw them leaves, and at least once a year. After rotating, update the secrets and restart the API.
- The publishable key and the project URL are the only Supabase values the frontend may receive.
- `sslmode=require` encrypts the connection but does not prove the server's identity. Enforce SSL and Network Restrictions (step 1) cover this for now; moving to `verify-full` with Supabase's CA certificate is a follow-up in `docs/BACKLOG.md`.

## Where credentials live

- **UAT, minimum:** the two role URLs in `backend/.env.uat` (ignored by Git; `.env.*` is in `.gitignore`), and the `postgres` password saved offline. Losing them is an inconvenience, not a disaster: reset the `postgres` password in the dashboard, then set the role passwords again with `\password`.
- **Before production:** move every credential (Supabase, DigitalOcean, Cloudflare, GitHub, the database passwords) into a password manager that the Union owns, with a vault shared with at least one other trusted officer, so access does not depend on one person's laptop. The project's handover requires the Union to own these accounts.
- **Never** in a `.env.example` file (it is tracked in Git), anywhere in `frontend/` (the frontend may only receive the project URL and the publishable key), chat messages, email or the SQL editor.

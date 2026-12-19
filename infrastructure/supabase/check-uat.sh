#!/usr/bin/env sh
# Checks a Supabase project against the FND-004 requirements. Read-only apart from one write
# that is rolled back. Needs psql, or Docker (it then uses the postgres image), and Python
# to read the URL.
#
#   DATABASE_URL              the API role's URL (never the migration role's)
#   SUPABASE_URL              https://<project-ref>.supabase.co
#   SUPABASE_PUBLISHABLE_KEY  the publishable (anon) key
#
# The values are read from the environment. The password is handed to psql through PGPASSWORD,
# never on a command line, where other users of the machine could read it. Nothing is printed.
set -eu

: "${DATABASE_URL:?set DATABASE_URL to the API role URL}"
: "${SUPABASE_URL:?set SUPABASE_URL}"
: "${SUPABASE_PUBLISHABLE_KEY:?set SUPABASE_PUBLISHABLE_KEY}"

# The first interpreter that really runs. (On Windows "python3" can be a Store shortcut that fails.)
py=""
for candidate in python3 python py; do
    if command -v "$candidate" >/dev/null 2>&1 && "$candidate" -c "" >/dev/null 2>&1; then
        py=$candidate
        break
    fi
done
[ -n "$py" ] || { echo "FAIL Python is needed to read DATABASE_URL" >&2; exit 1; }

# Split the URL into the PG* variables libpq reads. shlex.quote makes the output safe to eval.
# A failure here stops the script before anything connects.
settings=$("$py" - <<'PY'
import os, shlex, sys
from urllib.parse import parse_qs, unquote, urlsplit

url = urlsplit(os.environ["DATABASE_URL"].replace("postgresql+psycopg://", "postgresql://", 1))
if url.scheme not in ("postgresql", "postgres") or not url.hostname:
    sys.exit("FAIL DATABASE_URL is not a PostgreSQL URL")
mode = parse_qs(url.query).get("sslmode", [""])[0]
if mode not in ("require", "verify-ca", "verify-full"):
    sys.exit("FAIL DATABASE_URL must include sslmode=require")
values = {
    "PGHOST": url.hostname, "PGPORT": str(url.port or 5432),
    "PGUSER": unquote(url.username or ""), "PGPASSWORD": unquote(url.password or ""),
    "PGDATABASE": (url.path or "/postgres").lstrip("/") or "postgres", "PGSSLMODE": mode,
}
for key, value in values.items():
    print(f"export {key}={shlex.quote(value)}")
PY
) || exit 1
eval "$settings"

# The values travel by name only, so they never appear in the process list.
run_sql() {
    if command -v psql >/dev/null 2>&1; then
        psql --no-psqlrc --quiet --tuples-only --no-align -v ON_ERROR_STOP=1
    else
        docker run --rm -i -e PGHOST -e PGPORT -e PGUSER -e PGPASSWORD -e PGDATABASE -e PGSSLMODE \
            postgres:17-alpine psql --no-psqlrc --quiet --tuples-only --no-align -v ON_ERROR_STOP=1
    fi
}

pass() { echo "ok   $1"; }
fail() { echo "FAIL $1" >&2; exit 1; }

# 1. The API role can read and write the app schema (the write is rolled back).
if printf '%s\n' \
    "begin;" \
    "select count(*) from app.events;" \
    "insert into app.contact_messages (id, name, email, subject, message) values (gen_random_uuid(), 'check', 'check@example.invalid', 'check', 'check');" \
    "rollback;" | run_sql >/dev/null 2>&1; then
    pass "API role can read and write app tables"
else
    fail "API role could not read and write app tables (are the migrations applied?)"
fi

# 2. The API role cannot change the schema: the refusal must be a permission error, not any
#    other failure, and it must hold for the database and the public schema as well.
refusal=$(printf '%s\n' "create table app.check_forbidden (id int);" | run_sql 2>&1 >/dev/null || true)
case "$refusal" in
    *"permission denied"*) pass "API role cannot create tables in app" ;;
    *) printf '%s\n' "drop table if exists app.check_forbidden;" | run_sql >/dev/null 2>&1 || true
       fail "creating a table in app was not refused with 'permission denied'" ;;
esac
rights=$(printf '%s\n' \
    "select has_database_privilege(current_user, current_database(), 'CREATE') or has_schema_privilege(current_user, 'public', 'CREATE');" | run_sql 2>/dev/null || true)
[ "$rights" = "f" ] || fail "API role can create schemas or objects in public (got '$rights')"
pass "API role cannot create schemas or objects in public"

# 2b. From migration 0007 on: the API role cannot rewrite what a role may do, nor alter or remove
#     audit entries. (If igbo_api had another name, the migration's REVOKE would have done nothing.)
grants=$(printf '%s\n' \
    "select case when to_regclass('app.role_permissions') is null then 'absent'" \
    "  when has_table_privilege(current_user, 'app.roles', 'INSERT, UPDATE, DELETE')" \
    "    or has_table_privilege(current_user, 'app.permissions', 'INSERT, UPDATE, DELETE')" \
    "    or has_table_privilege(current_user, 'app.role_permissions', 'INSERT, UPDATE, DELETE')" \
    "    or has_table_privilege(current_user, 'app.audit_logs', 'UPDATE, DELETE, TRUNCATE') then 'writable'" \
    "  else 'ok' end;" | run_sql 2>/dev/null || true)
case "$grants" in
    ok) pass "API role cannot change the role map or the audit log" ;;
    absent) echo "skip role-map check: migration 0007 is not applied yet" ;;
    *) fail "API role can change the role map or the audit log (got '$grants')" ;;
esac

# 3. The Supabase web API does not serve app to an anonymous caller. Only the answers that mean
#    "refused" pass: anything else (no network, a mistyped URL, a server error, 200) is a failure.
code=$(curl --silent --output /dev/null --write-out '%{http_code}' --max-time 15 \
    --header "apikey: $SUPABASE_PUBLISHABLE_KEY" \
    --header "Accept-Profile: app" \
    "$SUPABASE_URL/rest/v1/events?select=id&limit=1" || true)
case "$code" in
    401 | 403 | 404 | 406) pass "the web API does not serve app (HTTP $code)" ;;
    *) fail "the web API check was inconclusive or the schema is served (HTTP $code); expected 401, 403, 404 or 406" ;;
esac

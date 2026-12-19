#!/usr/bin/env sh
# Verifies routing through Nginx on a running local stack.
set -eu
base="${1:-http://localhost:8080}"

check() {
    body=$(curl --fail --silent --show-error --retry 5 --retry-all-errors "$base$1")
    case "$body" in
        *"$2"*) echo "ok   $1" ;;
        *) echo "FAIL $1: expected '$2'" >&2; exit 1 ;;
    esac
}

check / "Igbo Union of Saint Louis"
check /health '"status":"ok"'
check /api/v1/health '"status":"ok"'
check /api/v1/health/ready '"status":"ok"'
# Needs the database migrated: alembic upgrade head.
check /api/v1/event-categories '"code":"cultural"'
check /api/v1/stats '"events_this_year"'

# Nginx limits on the public forms. A deliberately invalid body, so nothing is stored.
status() { curl --silent --output /dev/null --write-out '%{http_code}' "$@" || true; }

# The body is piped in, so no temporary file and no oversized command line.
code=$(head -c 50000 /dev/zero | tr '\000' 'x' | status --request POST --header 'content-type: application/json' --data-binary @- "$base/api/v1/new_membership")
[ "$code" = "413" ] || { echo "FAIL oversized form body: expected 413, got $code" >&2; exit 1; }
echo "ok   oversized form body refused by Nginx (413)"

limited=0
for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do
    code=$(status --request POST --header 'content-type: application/json' --data '{"email":"x"}' "$base/api/v1/contact")
    [ "$code" = "429" ] && limited=1
done
[ "$limited" = "1" ] || { echo "FAIL form rate limit: no 429 after 15 quick requests" >&2; exit 1; }
echo "ok   form rate limit answers 429"

# The sign-in routes have their own, stricter limit, which counts form posts only.
code=$(status "$base/login")
[ "$code" = "200" ] || { echo "FAIL the sign-in page itself should load freely: got $code" >&2; exit 1; }
limited=0
i=0
while [ "$i" -lt 40 ]; do
    code=$(status --request POST --data 'x=1' "$base/login")
    [ "$code" = "429" ] && limited=1
    i=$((i + 1))
done
[ "$limited" = "1" ] || { echo "FAIL sign-in rate limit: no 429 after 40 quick posts" >&2; exit 1; }
echo "ok   sign-in posts are rate limited (429)"

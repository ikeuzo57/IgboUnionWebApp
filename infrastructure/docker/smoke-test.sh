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

# Only Events Management accepts a body large enough for a picture.
big() { head -c 2000000 /dev/zero | tr '\000' 'x' | status --request POST --data-binary @- "$base$1"; }
code=$(big /events)
[ "$code" = "413" ] || { echo "FAIL a large body to an ordinary page: expected 413, got $code" >&2; exit 1; }
code=$(big /admin/events)
[ "$code" != "413" ] || { echo "FAIL a picture-sized body to Events Management was refused" >&2; exit 1; }
code=$(big /admin/sponsors)
[ "$code" != "413" ] || { echo "FAIL a logo-sized body to Sponsors management was refused" >&2; exit 1; }
echo "ok   large bodies are accepted only by Events and Sponsors management"

# The picture upload address takes a body of up to 12 MiB (and not more); the Gallery's pages no
# longer take a large body.
bigger() { head -c "$1" /dev/zero | tr '\000' 'x' | status --request POST --header 'content-type: application/octet-stream' --data-binary @- "$base$2"; }
code=$(bigger 11000000 /admin/images/upload)
[ "$code" != "413" ] || { echo "FAIL an 11 MB picture to the upload address was refused" >&2; exit 1; }
code=$(bigger 13000000 /admin/images/upload)
[ "$code" = "413" ] || { echo "FAIL a 13 MB body to the upload address: expected 413, got $code" >&2; exit 1; }
code=$(big /admin/gallery)
[ "$code" = "413" ] || { echo "FAIL a large body to Gallery Management: expected 413, got $code" >&2; exit 1; }
echo "ok   the upload address takes up to 12 MB; Gallery Management takes small forms only"

# Form posts are limited site-wide, because a Server Action is chosen by a header and not by the
# address. Posts to an ordinary page must run into the limit...
code=$(status "$base/login")
[ "$code" = "200" ] || { echo "FAIL the sign-in page itself should load freely: got $code" >&2; exit 1; }
limited=0
i=0
while [ "$i" -lt 40 ]; do
    code=$(status --request POST --data 'x=1' "$base/events")
    [ "$code" = "429" ] && limited=1
    i=$((i + 1))
done
[ "$limited" = "1" ] || { echo "FAIL post rate limit: no 429 after 40 quick posts to /events" >&2; exit 1; }
echo "ok   form posts to any page are rate limited (429)"
# ...and the sign-in routes share the same allowance, so they are limited too.
code=$(status --request POST --data 'x=1' "$base/login")
[ "$code" = "429" ] || { echo "FAIL sign-in posts are not limited: got $code" >&2; exit 1; }
echo "ok   sign-in posts are rate limited (429)"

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

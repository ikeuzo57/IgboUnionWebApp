#!/usr/bin/env sh
# Runs the browser tests inside the pinned Playwright image, so screenshots render the same
# on a laptop and in CI. The stack must be running and migrated, with sample events dated
# from 2098-01-01:
#   docker compose -f infrastructure/docker/compose.local.yml exec api alembic upgrade head
#   docker compose -f infrastructure/docker/compose.local.yml exec api python -m app.seed --anchor 2098-01-01
#
# Usage: sh infrastructure/docker/e2e.sh [--update-snapshots]
# CI sets E2E_NETWORK=host and BASE_URL=http://localhost:8080.
set -eu
# Pinned by digest: a re-pushed tag would change font rendering and the baselines.
image="mcr.microsoft.com/playwright:v1.66.0-noble@sha256:34fd38488e4367bb217f88795119f8f07eb2822ee8684d7f24d3430945319bbe"
base="${BASE_URL:-http://host.docker.internal:8080}"
if [ "${E2E_NETWORK:-}" = "host" ]; then
    network="--network host"
else
    network="--add-host host.docker.internal:host-gateway"
fi
# A named volume keeps the container's Linux node_modules away from the host copy.
# shellcheck disable=SC2086
docker run --rm --ipc=host $network \
    -e BASE_URL="$base" -e CI="${CI:-}" \
    -v "$(pwd)/frontend:/work" -v igbo-e2e-node-modules:/work/node_modules \
    -w /work "$image" \
    sh -c '[ node_modules/.package-lock.json -nt package-lock.json ] || npm ci --ignore-scripts --no-audit --no-fund; npx playwright test "$@"' sh "$@"

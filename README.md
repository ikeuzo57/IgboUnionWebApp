# Igbo Union of Saint Louis Digital Platform

Next.js frontend and FastAPI backend, run as separate containers behind Nginx.
See `CLAUDE.md`, `PROJECT_STATE.md` and `docs/adr/`.

## Prerequisites

- Docker with Compose
- Node 24
- Python 3.14 and [uv](https://docs.astral.sh/uv/) 0.13.14 or later

## Run the whole stack

```sh
docker compose -f infrastructure/docker/compose.local.yml up --build --wait
docker compose -f infrastructure/docker/compose.local.yml exec api alembic upgrade head
sh infrastructure/docker/smoke-test.sh
docker compose -f infrastructure/docker/compose.local.yml down
```

| URL | Served by |
|---|---|
| http://localhost:8080/ | Next.js |
| http://localhost:8080/health | Next.js |
| http://localhost:8080/events | Next.js (events list; `/events/<id>` for details) |
| http://localhost:8080/api/v1/health | FastAPI |
| http://localhost:8080/api/v1/health/ready | FastAPI, 503 if the database is down |
| http://localhost:8080/api/v1/events | FastAPI |
| http://localhost:8080/api/v1/event-categories | FastAPI |
| http://localhost:8080/api/v1/docs | FastAPI (not in production) |

## Develop one side

Frontend (http://localhost:3000):

```sh
cd frontend
npm ci
npm run dev
```

Backend (http://localhost:8000/api/v1/docs):

```sh
cd backend
cp .env.example .env
uv sync
uv run --env-file .env uvicorn app.main:app --reload
```

## Database

Local development uses PostgreSQL 17 from Compose, on `127.0.0.1:5432`
(use the address, not `localhost`, which is much slower on Windows)
(user `igbo`, password `igbo_local_only`, database `igbo`). Tables live in the
`app` schema. Migrations are never applied automatically.

```sh
docker compose -f infrastructure/docker/compose.local.yml up --wait db
cd backend
uv run --env-file .env alembic upgrade head
uv run --env-file .env alembic revision --autogenerate -m "describe the change"
```

Add this line to your `backend/.env` (local database only; never commit real credentials):

```sh
DATABASE_URL=postgresql+psycopg://igbo:igbo_local_only@127.0.0.1:5432/igbo
```

Query it with `psql` in the container, or connect pgAdmin or DBeaver using the values above:

```sh
docker compose -f infrastructure/docker/compose.local.yml exec db psql -U igbo -d igbo
```

`down` keeps the data. Adding `--volumes` deletes it.

### Browser tests

The Playwright tests run inside the same Docker image locally and in CI, so screenshots
render identically. Start the stack, migrate, load sample events dated from a fixed day, then run:

```sh
docker compose -f infrastructure/docker/compose.local.yml exec api python -m app.seed --anchor 2098-01-01
sh infrastructure/docker/e2e.sh
```

Add `--update-snapshots` to the last command to accept an intended visual change, then
commit the new files in `frontend/e2e/__screenshots__/`. Run the plain sample data command
again afterwards to get dates relative to today.

### Sample events

With the stack running and migrated, load three published events with future dates, five photo albums (their photo files
do not exist locally, so pages show placeholder tiles) and placeholder Home page counts
(members, newsletters, programs, sponsors). This only works against a local database, and is safe to run again:

```sh
docker compose -f infrastructure/docker/compose.local.yml exec api python -m app.seed
```

### Supabase (UAT)

The UAT database is a separate Supabase project. The owner's setup steps, the SQL that creates the two database roles, and the checks are in [docs/runbooks/supabase-uat.md](docs/runbooks/supabase-uat.md). In short:

- `DATABASE_URL` is the API role's URL. `MIGRATION_DATABASE_URL` is the migration role's URL and is read by Alembic only.
- Outside local development both URLs must include `sslmode=require`; the API and Alembic refuse to start without it.
- Keep these values in your untracked `backend/.env` or a password manager, never in Git or chat.
- The web container also reads `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` at run time (server only; never `NEXT_PUBLIC_`). Without them `/login` says sign-in is unavailable.
- `SUPABASE_URL` is the public project address (https). The API checks sign-in tokens against the keys it publishes; without it, `/api/v1/me` and every other signed-in route answer 503. See [docs/runbooks/supabase-auth.md](docs/runbooks/supabase-auth.md).

## Checks

```sh
cd frontend && npm run lint && npm run typecheck && npm test && npm run build
cd backend && uv run ruff check . && uv run ruff format --check . && uv run pytest
```

If you change the API, regenerate the contract the frontend is checked against (a backend
test fails when it is stale):

```sh
cd backend && uv run python scripts/export_openapi.py ../frontend/src/api/openapi.json
```

The migration test is skipped unless `TEST_DATABASE_URL` names a local database
ending in `_test`, because it downgrades that database. Create it once, then run:

```sh
docker compose -f infrastructure/docker/compose.local.yml exec db createdb -U igbo igbo_test
cd backend
TEST_DATABASE_URL=postgresql+psycopg://igbo:igbo_local_only@127.0.0.1:5432/igbo_test uv run pytest
```

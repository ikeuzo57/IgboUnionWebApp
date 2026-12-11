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
sh infrastructure/docker/smoke-test.sh
docker compose -f infrastructure/docker/compose.local.yml down
```

| URL | Served by |
|---|---|
| http://localhost:8080/ | Next.js |
| http://localhost:8080/health | Next.js |
| http://localhost:8080/api/v1/health | FastAPI |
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

## Checks

```sh
cd frontend && npm run lint && npm run typecheck && npm test && npm run build
cd backend && uv run ruff check . && uv run ruff format --check . && uv run pytest
```

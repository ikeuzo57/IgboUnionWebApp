# FND-005 — Database and migration baseline

Status: approved by the Principal Engineer, including the three decisions; implemented, CI pending.

## ROLE
Backend implementation agent (fastapi, database and testing skills).

## TASK
**Goal:** connect FastAPI to PostgreSQL through SQLAlchemy and establish Alembic, with no business tables.

## CONTEXT
Read CLAUDE.md, PROJECT_STATE.md, ADR-002, ADR-003, ADR-011, ADR-012 and `.claude/rules/database.md`.
Blueprint v3.5 sections 12, 30.4, 30.5 and 30.7. Section 30.4 governs identity: `auth.users` is canonical; no password hashes or Supabase tokens in application tables.

## SCOPE
- Dependencies: SQLAlchemy 2.1.10, Alembic 1.20.1, psycopg[binary] 3.3.10.
- `DATABASE_URL` setting, held as a secret and never logged.
- Engine and per-request session (synchronous SQLAlchemy), with connection timeout and pre-ping.
- Declarative base with a constraint naming convention.
- Alembic in `backend/alembic/`, with an initial revision that creates the `app` schema. The Alembic version table also lives there.
- `GET /api/v1/health/ready`: 200 when the database answers, 503 otherwise, with no error details. `/api/v1/health` stays database-independent.
- PostgreSQL container in `compose.local.yml`, not published beyond localhost, with local-only credentials.
- CI: PostgreSQL service in `backend-ci.yml`; run upgrade, `alembic check` and a downgrade on the disposable database.
- README and `.env.example` updates.

## CONSTRAINTS
- No business tables or business endpoints.
- No connection to Supabase UAT or production in this task.
- Migrations never run automatically on application startup.
- Tests that change the database refuse to run against a non-local host.
- No new paid infrastructure. No service-role key.

## DECISIONS TO CONFIRM
1. Application tables go in an `app` schema that the Supabase Data API does not expose. Tables in `public` can be reachable with the browser key unless row-level security blocks them.
2. Local and CI use `postgres:17-alpine`. Match the major version of the Supabase UAT project once it exists.
3. Synchronous SQLAlchemy, not async.

## UNCERTAINTY
Stop and report if a change needs a business rule, a table design or a Supabase-specific feature.

## DEFERRED
- Supabase connection mode (direct or pooler), TLS settings and a separate least-privilege migration role: the UAT deployment task.
- Business tables: PUB-001 and later.

## INPUT
``` yaml
affected_roles: []
api_requirements:
  - GET /api/v1/health/ready
data_requirements:
  - app schema only
security_requirements:
  - database URL never logged or returned
  - readiness response discloses no internals
```

## ACCEPTANCE CRITERIA
- [ ] `docker compose up` starts PostgreSQL, the API and the frontend through Nginx.
- [ ] `alembic upgrade head` and `downgrade base` succeed on a local empty database.
- [ ] `alembic check` reports no differences.
- [ ] `/api/v1/health/ready` returns 200 with the database up and 503 with it down.
- [ ] `/api/v1/health` returns 200 with the database down.
- [ ] No connection string appears in logs or responses.
- [ ] Lint and tests pass; both CI workflows pass.
- [ ] Security review has no unresolved critical or high findings.

# PROJECT_STATE.md

## Current Phase

Phase 1 --- Foundation

## Completed

-   Approved Blueprint (v3.5) and proposal (v13)
-   Approved UI prototype
-   Frontend changed to Next.js (ADR-011); hosting changed to Docker containers behind Nginx on one DigitalOcean Droplet, Cloudflare DNS/CDN/TLS only (ADR-004/005/011 amended)
-   Governance kit reconciled; source documents in `docs/blueprint/` and `docs/ui-reference/`

## In Progress

-   FND-001 (branch `feature/fnd-001-bootstrap`): scaffold built and validated locally; versions and `uv` approved by the owner before scaffolding. Awaiting PR into `uat` and first GitHub CI run.

## Next

1.  FND-001: open PR into `uat`, confirm both CI workflows pass, set branch protection on `main` and `uat`.
2.  FND-005: SQLAlchemy/Alembic baseline.
3.  Create Supabase UAT project (owner approval if paid).
4.  Infrastructure task: DigitalOcean setup/deploy/rollback scripts, GHCR, UAT deploy workflow, Nginx TLS and forwarded-header trust (needs Droplet spend approval).
5.  Export prototype screens to `docs/ui-reference/` as visual baselines.
6.  PUB-001: Events proof slice.

## Follow-ups

-   ESLint 9 is out of support; upgrade to 10 when the Next.js lint plugins support it.
-   TypeScript held at 6.0 until lint tooling supports 7.
-   Starlette's test client prefers `httpx2` over `httpx`.
-   CI still lacks secret scan, dependency scan and OpenAPI diff (playbook section 10).

## Accepted Decisions

-   Modular monolith first
-   Next.js / React frontend
-   FastAPI backend
-   Supabase Auth/PostgreSQL/Storage
-   DigitalOcean hosting (Next.js and FastAPI)
-   Python 3.14 (ADR-012)
-   Cloudflare DNS/CDN/TLS only
-   UAT = `staging.<domain>` on the same Droplet as production, deployed from the `uat` branch; production deploys from `main` with manual approval
-   Nginx + Docker Compose; images in GHCR
-   Approved prototype is UI source of truth
-   Human approval for production

## Open Decisions

-   Membership number format
-   Final role-to-permission matrix
-   Member directory privacy defaults
-   Final dues categories/rules
-   Approved news-source list
-   Production domain/subdomain names
-   Supabase JWT signing (JWKS) and MFA (aal2) enforcement in FastAPI
-   Blueprint says Argon2id password hashing; conflicts with ADR-002 (Supabase owns passwords)

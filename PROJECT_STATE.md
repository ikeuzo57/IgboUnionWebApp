# PROJECT_STATE.md

## Current Phase

Phase 1 --- Foundation

## Completed

-   FND-001 repository bootstrap: merged to `uat` and `main`; both CI workflows passed
-   Approved Blueprint (v3.5) and proposal (v13)
-   Approved UI prototype
-   Frontend changed to Next.js (ADR-011); hosting changed to Docker containers behind Nginx on one DigitalOcean Droplet, Cloudflare DNS/CDN/TLS only (ADR-004/005/011 amended)
-   Governance kit reconciled; source documents in `docs/blueprint/` and `docs/ui-reference/`

## In Progress

-   FND-005 (branch `feature/fnd-005-database-baseline`): built and validated locally; awaiting commit, PR into `uat` and CI

## Next

1.  FND-005: commit, open PR into `uat`, confirm both CI workflows pass.
2.  Set branch protection on `main` and `uat` if not already done. Feature PRs go into `uat`, then `uat` -> `main`.
3.  Create Supabase UAT project (owner approval if paid).
4.  Infrastructure task: DigitalOcean setup/deploy/rollback scripts, GHCR, UAT deploy workflow, Nginx TLS and forwarded-header trust (needs Droplet spend approval).
5.  Export prototype screens to `docs/ui-reference/` as visual baselines.
6.  PUB-001: Events proof slice.

## Follow-ups

-   ESLint 9 is out of support; upgrade to 10 when the Next.js lint plugins support it.
-   TypeScript held at 6.0 until lint tooling supports 7.
-   Starlette's test client prefers `httpx2` over `httpx`.
-   CI still lacks secret scan, dependency scan and OpenAPI diff (playbook section 10).
-   Required before UAT is public (infrastructure task):
    -   Restrict or rate-limit `/api/v1/health/ready`; it is anonymous and uses a database connection.
    -   Run migrations with a separate role; limit the API role to data access on `app`.
    -   Confirm `app` is not in the Supabase Data API's exposed schemas.
    -   Choose the Supabase connection mode and TLS settings.
    -   No `db` service or local default credentials in the Droplet Compose file.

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
-   Application tables live in the `app` schema; PostgreSQL 17 locally and in CI; synchronous SQLAlchemy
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

# PROJECT_STATE.md

## Current Phase

Phase 1 --- Foundation

## Completed

-   Approved Blueprint (v3.5) and proposal (v13)
-   Approved UI prototype
-   Frontend changed to Next.js (ADR-011); hosting changed to Docker containers behind Nginx on one DigitalOcean Droplet, Cloudflare DNS/CDN/TLS only (ADR-004/005/011 amended)
-   Governance kit reconciled; source documents in `docs/blueprint/` and `docs/ui-reference/`

## In Progress

-   FND-001: version report and plan (branch `feature/fnd-001-bootstrap`)

## Next

1.  FND-001: scaffold `frontend/` and `backend/`, Dockerfiles, Nginx, `compose.local.yml`, `/health`, CI. Report version choices before implementing.
2.  Create Supabase UAT project (owner approval if paid).
3.  Infrastructure task: DigitalOcean setup/deploy/rollback scripts, GHCR, UAT deploy workflow (needs Droplet spend approval).
4.  Export prototype screens to `docs/ui-reference/` as visual baselines.
5.  PUB-001: Events proof slice.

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

# PROJECT_STATE.md

## Current Phase

Phase 1 --- Foundation

## Completed

-   Approved Blueprint (v3.4) and proposal (v12)
-   Approved UI prototype
-   Architecture direction selected; frontend changed to Next.js (ADR-011)
-   Governance kit migrated to Next.js; hosting wording reconciled (ADR-005 amended)
-   Source documents placed in `docs/blueprints/` and `docs/ui-reference/`

## In Progress

-   Architecture validation follow-ups (see Open Decisions)

## Next

1.  FND-001: scaffold Next.js (App Router) and FastAPI, `/health`, CI, local startup, Workers/OpenNext preview check. Report version/adapter choices before implementing.
2.  Create Supabase UAT project (needs owner approval if paid).
3.  Deploy `/health` to DigitalOcean UAT (needs spend approval; not part of FND-001).
4.  Export prototype screens to `docs/ui-reference/` as baseline images.
5.  PUB-001: Events proof slice.

## Accepted Decisions

-   Modular monolith first
-   Next.js / React frontend
-   FastAPI backend
-   Supabase Auth/PostgreSQL/Storage
-   DigitalOcean API hosting
-   Cloudflare edge/frontend
-   Approved prototype is UI source of truth
-   Human approval for production

## Open Decisions

-   Membership number format
-   Final role-to-permission matrix
-   Member directory privacy defaults
-   Final dues categories/rules
-   Approved news-source list
-   Production domain/subdomain names
-   Browser-to-FastAPI call pattern (direct bearer vs Next.js proxy)
-   Supabase JWT signing (JWKS) and MFA (aal2) enforcement in FastAPI
-   Workers plan/bundle-size cost vs $39-$58/month estimate
-   Blueprint says Argon2id password hashing and separate UI/API repos; conflicts with ADR-002 (Supabase owns passwords) and monorepo layout

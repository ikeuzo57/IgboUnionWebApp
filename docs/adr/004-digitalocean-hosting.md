# ADR --- DigitalOcean Hosting

**Status:** Accepted (amended: now hosts both Next.js and FastAPI; see ADR-011)

## Context

The Igbo Union Digital Platform requires a low-cost, maintainable
implementation consistent with the approved Blueprint.

## Decision

Host the Next.js and FastAPI workloads as separate Docker containers,
orchestrated by Docker Compose behind an Nginx reverse proxy, on one small
DigitalOcean Basic Droplet in a U.S. region. Keep PostgreSQL/Auth/Storage
managed by Supabase. Images are built by GitHub Actions and published to
GitHub Container Registry (GHCR); the Droplet only pulls and runs them.

## Consequences

-   Agents must follow this decision unless a superseding ADR is
    explicitly approved.
-   Material deviations require Principal Engineer review.
-   Single-host capacity is tight (2 GB / 1 vCPU): build in CI only, add
    swap, monitor memory. Scale-out requires a new ADR.

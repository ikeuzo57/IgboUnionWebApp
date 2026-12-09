# ADR --- DigitalOcean API Hosting

**Status:** Accepted

## Context

The Igbo Union Digital Platform requires a low-cost, maintainable
implementation consistent with the approved Blueprint.

## Decision

Host the FastAPI Docker workload on a small DigitalOcean Basic Droplet
in a U.S. region. Keep PostgreSQL/Auth/Storage managed by Supabase.

## Consequences

-   Agents must follow this decision unless a superseding ADR is
    explicitly approved.
-   Material deviations require Principal Engineer review.

# ADR --- OpenAPI Contract

**Status:** Accepted

## Context

The Igbo Union Digital Platform requires a low-cost, maintainable
implementation consistent with the approved Blueprint.

## Decision

Treat FastAPI OpenAPI output as the service contract and derive Next.js
client types/clients from it where practical.

## Consequences

-   Agents must follow this decision unless a superseding ADR is
    explicitly approved.
-   Material deviations require Principal Engineer review.

# ADR --- FastAPI Authorization

**Status:** Accepted

## Context

The Igbo Union Digital Platform requires a low-cost, maintainable
implementation consistent with the approved Blueprint.

## Decision

FastAPI validates authenticated identity and enforces business/object
authorization. Next.js route checks are not a security boundary.

## Consequences

-   Agents must follow this decision unless a superseding ADR is
    explicitly approved.
-   Material deviations require Principal Engineer review.

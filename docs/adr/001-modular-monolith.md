# ADR --- Modular Monolith

**Status:** Accepted

## Context

The Igbo Union Digital Platform requires a low-cost, maintainable
implementation consistent with the approved Blueprint.

## Decision

Use one FastAPI deployable organized by business modules. Avoid
microservices until scale or team boundaries create a demonstrated need.

## Consequences

-   Agents must follow this decision unless a superseding ADR is
    explicitly approved.
-   Material deviations require Principal Engineer review.
